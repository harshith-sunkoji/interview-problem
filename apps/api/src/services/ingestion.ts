import crypto from 'crypto';
import Decimal from 'decimal.js';
import { Prisma, PrismaClient } from '@prisma/client';
import {
  extractGroupIdFromFilename,
  formatUtcDate,
  parseClaimsCsv,
  RowError,
} from './csvParser';

export const ALERT_THRESHOLDS = [50, 75, 100] as const;

export interface IngestionSummary {
  uploadId: number;
  groupId: string;
  filename: string;
  layoutDetected: string;
  rowsTotal: number;
  rowsAccepted: number;
  rowsSkippedOlder: number;
  rowsSkippedDuplicate: number;
  rowsRejected: number;
  alertsCreated: number;
  errors: RowError[];
}

function hashGroupId(groupId: string): number {
  let hash = 0;
  for (let i = 0; i < groupId.length; i++) {
    hash = (hash * 31 + groupId.charCodeAt(i)) | 0;
  }
  return hash;
}

function canonicalDatesEqual(a: Date, b: Date): boolean {
  return formatUtcDate(a) === formatUtcDate(b);
}

function canonicalDecimalsEqual(a: Prisma.Decimal | Decimal, b: Decimal): boolean {
  return new Decimal(a.toString()).equals(b);
}

/**
 * Ingests a single claims CSV file for a group inside a serializable group-locked
 * database transaction.
 */
export async function ingestClaimsFile(
  prisma: PrismaClient,
  params: {
    filename: string;
    content: string;
    uploadedById: number;
    groupIdOverride?: string;
  },
): Promise<IngestionSummary> {
  const groupId = (
    params.groupIdOverride ||
    extractGroupIdFromFilename(params.filename) ||
    ''
  )
    .trim()
    .toUpperCase();

  if (!groupId) {
    throw new Error(
      `Cannot determine group ID from filename "${params.filename}". Expected prefix like GA_ or GB_.`,
    );
  }

  const group = await prisma.group.findUnique({ where: { id: groupId } });
  if (!group) {
    throw new Error(`Unknown group ID "${groupId}".`);
  }

  const fileHash = crypto.createHash('sha256').update(params.content).digest('hex');
  const parsed = parseClaimsCsv(params.content);

  return prisma.$transaction(
    async (tx) => {
      // Prevent concurrent uploads for the same group from corrupting totals/alerts
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(${hashGroupId(groupId)})`;

      const [policies, groupMembers, allMembers] = await Promise.all([
        tx.policy.findMany({
          where: { groupId },
          orderBy: { policyStart: 'asc' },
        }),
        tx.member.findMany({
          where: { groupId },
          select: { memberId: true },
        }),
        tx.member.findMany({
          select: { memberId: true, groupId: true },
        }),
      ]);

      const groupMemberSet = new Set(groupMembers.map((m) => m.memberId));
      const memberToGroup = new Map<string, string>();
      for (const m of allMembers) {
        if (!memberToGroup.has(m.memberId)) {
          memberToGroup.set(m.memberId, m.groupId);
        }
      }

      const findPolicyForDate = (serviceDate: Date) => {
        const d = formatUtcDate(serviceDate);
        return (
          policies.find(
            (p) => d >= formatUtcDate(p.policyStart) && d <= formatUtcDate(p.policyEnd),
          ) ?? null
        );
      };

      const upload = await tx.claimUpload.create({
        data: {
          groupId,
          filename: params.filename,
          fileHash,
          layoutDetected: parsed.layout,
          uploadedById: params.uploadedById,
          rowsTotal: parsed.totalDataRows,
        },
      });

      const errors: RowError[] = [...parsed.errors];
      let rowsAccepted = 0;
      let rowsSkippedOlder = 0;
      let rowsSkippedDuplicate = 0;
      const affectedMemberPolicies = new Map<string, { memberId: string; policyId: number }>();

      for (const row of parsed.rows) {
        // Validate member belongs to this group
        if (!groupMemberSet.has(row.memberId)) {
          const otherGroup = memberToGroup.get(row.memberId);
          if (otherGroup) {
            errors.push({
              rowNumber: row.rowNumber,
              reason: `Member "${row.memberId}" belongs to group "${otherGroup}", not "${groupId}"`,
              rawRow: row.rawRow,
            });
          } else {
            errors.push({
              rowNumber: row.rowNumber,
              reason: `Unknown member "${row.memberId}"`,
              rawRow: row.rawRow,
            });
          }
          continue;
        }

        const effectiveAmount =
          row.status === 'REVERSED' ? new Decimal(0) : row.paidAmount;

        // Check if this exact (groupId, claimId, version) already exists
        const existingVersion = await tx.claimVersion.findUnique({
          where: {
            groupId_claimId_version: {
              groupId,
              claimId: row.claimId,
              version: row.version,
            },
          },
        });

        if (existingVersion) {
          const isIdentical =
            existingVersion.memberId === row.memberId &&
            canonicalDatesEqual(existingVersion.serviceDate, row.serviceDate) &&
            canonicalDatesEqual(existingVersion.paidDate, row.paidDate) &&
            canonicalDecimalsEqual(existingVersion.paidAmount, row.paidAmount) &&
            existingVersion.status === row.status &&
            (existingVersion.diagnosisCode ?? null) === (row.diagnosisCode ?? null);

          if (isIdentical) {
            rowsSkippedDuplicate++;
            continue;
          }

          errors.push({
            rowNumber: row.rowNumber,
            reason: `Conflicting duplicate for claim "${row.claimId}" version ${row.version}: existing (${existingVersion.memberId}, ${formatUtcDate(existingVersion.serviceDate)}, ${existingVersion.paidAmount.toString()}, ${existingVersion.status}, ${existingVersion.diagnosisCode ?? 'none'}) vs incoming (${row.memberId}, ${formatUtcDate(row.serviceDate)}, ${row.paidAmount.toString()}, ${row.status}, ${row.diagnosisCode ?? 'none'})`,
            rawRow: row.rawRow,
          });
          continue;
        }

        // Record the immutable claim version
        await tx.claimVersion.create({
          data: {
            groupId,
            claimId: row.claimId,
            version: row.version,
            memberId: row.memberId,
            serviceDate: row.serviceDate,
            paidDate: row.paidDate,
            paidAmount: row.paidAmount.toFixed(2),
            effectiveAmount: effectiveAmount.toFixed(2),
            status: row.status,
            diagnosisCode: row.diagnosisCode,
            uploadId: upload.id,
          },
        });

        // Update current_claims only if this version is newer than any existing version
        const current = await tx.currentClaim.findUnique({
          where: {
            groupId_claimId: {
              groupId,
              claimId: row.claimId,
            },
          },
        });

        const matchedPolicy = findPolicyForDate(row.serviceDate);

        if (!current) {
          await tx.currentClaim.create({
            data: {
              groupId,
              claimId: row.claimId,
              version: row.version,
              memberId: row.memberId,
              policyId: matchedPolicy?.id ?? null,
              serviceDate: row.serviceDate,
              paidDate: row.paidDate,
              paidAmount: row.paidAmount.toFixed(2),
              effectiveAmount: effectiveAmount.toFixed(2),
              status: row.status,
              diagnosisCode: row.diagnosisCode,
            },
          });
          rowsAccepted++;
          if (matchedPolicy) {
            affectedMemberPolicies.set(`${row.memberId}::${matchedPolicy.id}`, {
              memberId: row.memberId,
              policyId: matchedPolicy.id,
            });
          }
        } else if (row.version > current.version) {
          await tx.currentClaim.update({
            where: {
              groupId_claimId: {
                groupId,
                claimId: row.claimId,
              },
            },
            data: {
              version: row.version,
              memberId: row.memberId,
              policyId: matchedPolicy?.id ?? null,
              serviceDate: row.serviceDate,
              paidDate: row.paidDate,
              paidAmount: row.paidAmount.toFixed(2),
              effectiveAmount: effectiveAmount.toFixed(2),
              status: row.status,
              diagnosisCode: row.diagnosisCode,
            },
          });
          rowsAccepted++;
          if (current.policyId) {
            affectedMemberPolicies.set(`${current.memberId}::${current.policyId}`, {
              memberId: current.memberId,
              policyId: current.policyId,
            });
          }
          if (matchedPolicy) {
            affectedMemberPolicies.set(`${row.memberId}::${matchedPolicy.id}`, {
              memberId: row.memberId,
              policyId: matchedPolicy.id,
            });
          }
        } else {
          // Older version arrived late: stored in claim_versions for audit, changes nothing in current_claims
          rowsSkippedOlder++;
        }
      }

      // Persist all row errors
      if (errors.length > 0) {
        await tx.claimUploadError.createMany({
          data: errors.map((e) => ({
            uploadId: upload.id,
            rowNumber: e.rowNumber,
            reason: e.reason,
            rawRow: e.rawRow,
          })),
        });
      }

      // Check alert thresholds for every affected (member, policy) after this file is loaded
      let alertsCreated = 0;
      if (affectedMemberPolicies.size > 0) {
        const policyById = new Map(policies.map((p) => [p.id, p]));
        const lasers = await tx.laser.findMany({ where: { groupId } });
        const laserMap = new Map<string, Decimal>();
        for (const l of lasers) {
          laserMap.set(
            `${l.memberId}::${formatUtcDate(l.policyStart)}`,
            new Decimal(l.specificDeductible.toString()),
          );
        }

        for (const { memberId, policyId } of affectedMemberPolicies.values()) {
          const policy = policyById.get(policyId);
          if (!policy) continue;

          const deductible =
            laserMap.get(`${memberId}::${formatUtcDate(policy.policyStart)}`) ??
            new Decimal(policy.specificDeductible.toString());

          const agg = await tx.currentClaim.aggregate({
            where: { groupId, memberId, policyId },
            _sum: { effectiveAmount: true },
          });

          const spend = new Decimal(agg._sum.effectiveAmount?.toString() ?? '0');

          for (const thresholdPct of ALERT_THRESHOLDS) {
            const thresholdAmount = deductible.mul(thresholdPct).div(100);
            if (spend.gte(thresholdAmount)) {
              const result = await tx.alert.createMany({
                data: [
                  {
                    groupId,
                    memberId,
                    policyId,
                    thresholdPct,
                    status: 'open',
                    spendAtTrigger: spend.toFixed(2),
                    deductibleAtTrigger: deductible.toFixed(2),
                    triggeredByUploadId: upload.id,
                  },
                ],
                skipDuplicates: true,
              });
              alertsCreated += result.count;
            }
          }
        }
      }

      await tx.claimUpload.update({
        where: { id: upload.id },
        data: {
          rowsAccepted,
          rowsSkippedOlder,
          rowsSkippedDuplicate,
          rowsRejected: errors.length,
        },
      });

      return {
        uploadId: upload.id,
        groupId,
        filename: params.filename,
        layoutDetected: parsed.layout,
        rowsTotal: parsed.totalDataRows,
        rowsAccepted,
        rowsSkippedOlder,
        rowsSkippedDuplicate,
        rowsRejected: errors.length,
        alertsCreated,
        errors,
      };
    },
    {
      maxWait: 10000,
      timeout: 60000,
    },
  );
}
