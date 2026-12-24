import Decimal from 'decimal.js';
import { PrismaClient } from '@prisma/client';
import { formatUtcDate } from './csvParser';

export interface MemberSpendRow {
  memberId: string;
  firstName: string;
  lastName: string;
  relationship: string;
  deductible: string;
  isLasered: boolean;
  spend: string;
  pctUsed: number;
  excess: string;
  claimCount: number;
  highestAlertThreshold: number | null;
}

export async function getMemberSpendForPolicy(
  prisma: PrismaClient,
  groupId: string,
  policyId: number,
  options?: { sort?: 'pct_used' | 'spend' | 'excess' | 'member_id'; search?: string },
): Promise<MemberSpendRow[]> {
  const policy = await prisma.policy.findFirst({
    where: { id: policyId, groupId },
  });
  if (!policy) {
    throw new Error(`Policy ${policyId} not found for group ${groupId}`);
  }

  const [members, lasers, groupedClaims, alerts] = await Promise.all([
    prisma.member.findMany({
      where: { groupId },
      orderBy: { memberId: 'asc' },
    }),
    prisma.laser.findMany({
      where: {
        groupId,
        policyStart: policy.policyStart,
      },
    }),
    prisma.currentClaim.groupBy({
      by: ['memberId'],
      where: { groupId, policyId },
      _sum: { effectiveAmount: true },
      _count: { claimId: true },
    }),
    prisma.alert.findMany({
      where: { groupId, policyId },
      select: { memberId: true, thresholdPct: true },
    }),
  ]);

  const laserMap = new Map<string, Decimal>();
  for (const l of lasers) {
    laserMap.set(l.memberId, new Decimal(l.specificDeductible.toString()));
  }

  const spendMap = new Map<string, { spend: Decimal; claimCount: number }>();
  for (const row of groupedClaims) {
    spendMap.set(row.memberId, {
      spend: new Decimal(row._sum.effectiveAmount?.toString() ?? '0'),
      claimCount: row._count.claimId,
    });
  }

  const alertMap = new Map<string, number>();
  for (const a of alerts) {
    const prev = alertMap.get(a.memberId) ?? 0;
    if (a.thresholdPct > prev) {
      alertMap.set(a.memberId, a.thresholdPct);
    }
  }

  const baseDeductible = new Decimal(policy.specificDeductible.toString());
  const search = options?.search?.trim().toLowerCase() ?? '';

  let rows: MemberSpendRow[] = members
    .map((m) => {
      const laserDeductible = laserMap.get(m.memberId);
      const deductible = laserDeductible ?? baseDeductible;
      const entry = spendMap.get(m.memberId);
      const spend = entry?.spend ?? new Decimal(0);
      const excess = spend.gt(deductible) ? spend.minus(deductible) : new Decimal(0);
      const pctUsed = deductible.gt(0)
        ? spend.div(deductible).mul(100).toDecimalPlaces(2).toNumber()
        : 0;

      return {
        memberId: m.memberId,
        firstName: m.firstName,
        lastName: m.lastName,
        relationship: m.relationship,
        deductible: deductible.toFixed(2),
        isLasered: Boolean(laserDeductible),
        spend: spend.toFixed(2),
        pctUsed,
        excess: excess.toFixed(2),
        claimCount: entry?.claimCount ?? 0,
        highestAlertThreshold: alertMap.get(m.memberId) ?? null,
      };
    })
    .filter((r) => {
      if (!search) return true;
      return (
        r.memberId.toLowerCase().includes(search) ||
        `${r.firstName} ${r.lastName}`.toLowerCase().includes(search)
      );
    });

  const sort = options?.sort ?? 'pct_used';
  rows.sort((a, b) => {
    if (sort === 'member_id') return a.memberId.localeCompare(b.memberId);
    if (sort === 'spend') return Number(b.spend) - Number(a.spend);
    if (sort === 'excess') return Number(b.excess) - Number(a.excess);
    // Default: ranked by % used desc, then spend desc, then memberId asc
    if (b.pctUsed !== a.pctUsed) return b.pctUsed - a.pctUsed;
    if (Number(b.spend) !== Number(a.spend)) return Number(b.spend) - Number(a.spend);
    return a.memberId.localeCompare(b.memberId);
  });

  return rows;
}

export async function getMemberClaimsDrilldown(
  prisma: PrismaClient,
  groupId: string,
  memberId: string,
) {
  const member = await prisma.member.findUnique({
    where: { groupId_memberId: { groupId, memberId } },
  });
  if (!member) return null;

  const [currentClaims, versions, policies] = await Promise.all([
    prisma.currentClaim.findMany({
      where: { groupId, memberId },
      orderBy: [{ serviceDate: 'desc' }, { claimId: 'asc' }],
    }),
    prisma.claimVersion.findMany({
      where: { groupId, memberId },
      include: {
        upload: {
          select: { id: true, filename: true, uploadedAt: true },
        },
      },
      orderBy: [{ claimId: 'asc' }, { version: 'desc' }],
    }),
    prisma.policy.findMany({
      where: { groupId },
      orderBy: { policyStart: 'asc' },
    }),
  ]);

  const versionsByClaim = new Map<string, typeof versions>();
  for (const v of versions) {
    const list = versionsByClaim.get(v.claimId) ?? [];
    list.push(v);
    versionsByClaim.set(v.claimId, list);
  }

  const policyMap = new Map(
    policies.map((p) => [
      p.id,
      `${formatUtcDate(p.policyStart)} to ${formatUtcDate(p.policyEnd)}`,
    ]),
  );

  return {
    member: {
      memberId: member.memberId,
      groupId: member.groupId,
      firstName: member.firstName,
      lastName: member.lastName,
      dateOfBirth: formatUtcDate(member.dateOfBirth),
      relationship: member.relationship,
    },
    claims: currentClaims.map((c) => ({
      claimId: c.claimId,
      currentVersion: c.version,
      policyId: c.policyId,
      policyLabel: c.policyId ? policyMap.get(c.policyId) ?? null : 'Outside policy years',
      serviceDate: formatUtcDate(c.serviceDate),
      paidDate: formatUtcDate(c.paidDate),
      paidAmount: c.paidAmount.toFixed(2),
      effectiveAmount: c.effectiveAmount.toFixed(2),
      status: c.status,
      diagnosisCode: c.diagnosisCode,
      versions: (versionsByClaim.get(c.claimId) ?? []).map((v) => ({
        version: v.version,
        serviceDate: formatUtcDate(v.serviceDate),
        paidDate: formatUtcDate(v.paidDate),
        paidAmount: v.paidAmount.toFixed(2),
        effectiveAmount: v.effectiveAmount.toFixed(2),
        status: v.status,
        diagnosisCode: v.diagnosisCode,
        uploadFilename: v.upload.filename,
        uploadedAt: v.upload.uploadedAt.toISOString(),
      })),
    })),
  };
}
