import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import bcrypt from 'bcryptjs';
import multer from 'multer';
import { z } from 'zod';
import { AlertStatus, ClaimStatus } from '@prisma/client';
import { prisma } from './lib/prisma';
import { config } from './lib/config';
import {
  AUTH_COOKIE_NAME,
  canAccessGroup,
  requireAnalyst,
  requireAuth,
  signAuthToken,
} from './middleware/auth';
import { formatUtcDate } from './services/csvParser';
import { ingestClaimsFile } from './services/ingestion';
import { getMemberClaimsDrilldown, getMemberSpendForPolicy } from './services/spend';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 50 * 1024 * 1024, // 50 MB
  },
});

export function createApp() {
  const app = express();

  app.use(
    cors({
      origin: config.CORS_ORIGIN.split(',').map((o) => o.trim()),
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '2mb' }));
  app.use(cookieParser());

  // Health check
  app.get('/api/health', async (_req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      res.json({ status: 'ok' });
    } catch {
      res.status(503).json({ status: 'error', error: 'Database unavailable' });
    }
  });

  // ── Auth ──────────────────────────────────────────────────────────────────

  const loginSchema = z.object({
    email: z.string().email(),
    password: z.string().min(1),
  });

  app.post('/api/auth/login', async (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid email and password are required.' });
      return;
    }

    const email = parsed.data.email.trim().toLowerCase();
    const user = await prisma.user.findUnique({
      where: { email },
      include: { userGroups: { select: { groupId: true } } },
    });

    if (!user) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const valid = await bcrypt.compare(parsed.data.password, user.passwordHash);
    if (!valid) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const token = signAuthToken({ id: user.id, email: user.email, role: user.role });

    res.cookie(AUTH_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: config.COOKIE_SECURE,
      maxAge: 12 * 60 * 60 * 1000,
    });

    res.json({
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        groupIds: user.userGroups.map((ug) => ug.groupId),
      },
      token,
    });
  });

  app.post('/api/auth/logout', (_req, res) => {
    res.clearCookie(AUTH_COOKIE_NAME, {
      httpOnly: true,
      sameSite: 'lax',
      secure: config.COOKIE_SECURE,
    });
    res.json({ ok: true });
  });

  app.get('/api/auth/me', requireAuth, (req, res) => {
    res.json({ user: req.user });
  });

  // ── Groups & Policies ─────────────────────────────────────────────────────

  app.get('/api/groups', requireAuth, async (req, res) => {
    const user = req.user!;
    const where =
      user.role === 'analyst' ? {} : { id: { in: user.groupIds } };

    const groups = await prisma.group.findMany({
      where,
      orderBy: { id: 'asc' },
      include: {
        policies: {
          orderBy: { policyStart: 'desc' },
        },
        _count: {
          select: {
            members: true,
            alerts: { where: { status: 'open' } },
          },
        },
      },
    });

    res.json({
      groups: groups.map((g) => ({
        id: g.id,
        name: g.name,
        memberCount: g._count.members,
        openAlertCount: g._count.alerts,
        policies: g.policies.map((p) => ({
          id: p.id,
          policyStart: formatUtcDate(p.policyStart),
          policyEnd: formatUtcDate(p.policyEnd),
          specificDeductible: p.specificDeductible.toFixed(2),
        })),
      })),
    });
  });

  app.get('/api/groups/:groupId/policies', requireAuth, async (req, res) => {
    const groupId = String(req.params.groupId).toUpperCase();
    if (!canAccessGroup(req.user!, groupId)) {
      res.status(403).json({ error: 'Access denied to this group.' });
      return;
    }

    const policies = await prisma.policy.findMany({
      where: { groupId },
      orderBy: { policyStart: 'desc' },
    });

    res.json({
      policies: policies.map((p) => ({
        id: p.id,
        groupId: p.groupId,
        policyStart: formatUtcDate(p.policyStart),
        policyEnd: formatUtcDate(p.policyEnd),
        specificDeductible: p.specificDeductible.toFixed(2),
      })),
    });
  });

  // ── Spend & Member Drill-Down ─────────────────────────────────────────────

  app.get('/api/groups/:groupId/spend', requireAuth, async (req, res) => {
    const groupId = String(req.params.groupId).toUpperCase();
    if (!canAccessGroup(req.user!, groupId)) {
      res.status(403).json({ error: 'Access denied to this group.' });
      return;
    }

    const group = await prisma.group.findUnique({ where: { id: groupId } });
    if (!group) {
      res.status(404).json({ error: 'Group not found.' });
      return;
    }

    let policyId: number | undefined;
    if (req.query.policyId) {
      const parsedId = Number(req.query.policyId);
      if (!Number.isInteger(parsedId) || parsedId <= 0) {
        res.status(400).json({ error: 'Invalid policyId.' });
        return;
      }
      policyId = parsedId;
    } else {
      const latestPolicy = await prisma.policy.findFirst({
        where: { groupId },
        orderBy: { policyStart: 'desc' },
      });
      policyId = latestPolicy?.id;
    }

    if (!policyId) {
      res.status(404).json({ error: 'No policy found for this group.' });
      return;
    }

    const sortParam = String(req.query.sort ?? 'pct_used');
    const allowedSorts = ['pct_used', 'spend', 'excess', 'member_id'] as const;
    const sort = allowedSorts.includes(sortParam as (typeof allowedSorts)[number])
      ? (sortParam as (typeof allowedSorts)[number])
      : 'pct_used';

    const search = typeof req.query.search === 'string' ? req.query.search : undefined;

    try {
      const rows = await getMemberSpendForPolicy(prisma, groupId, policyId, {
        sort,
        search,
      });

      const policy = await prisma.policy.findUnique({ where: { id: policyId } });

      res.json({
        groupId,
        groupName: group.name,
        policy: policy
          ? {
              id: policy.id,
              policyStart: formatUtcDate(policy.policyStart),
              policyEnd: formatUtcDate(policy.policyEnd),
              specificDeductible: policy.specificDeductible.toFixed(2),
            }
          : null,
        summary: {
          memberCount: rows.length,
          totalSpend: rows.reduce((sum, r) => sum + Number(r.spend), 0).toFixed(2),
          totalExcess: rows.reduce((sum, r) => sum + Number(r.excess), 0).toFixed(2),
          membersOver50: rows.filter((r) => r.pctUsed >= 50).length,
          membersOver100: rows.filter((r) => r.pctUsed >= 100).length,
        },
        members: rows,
      });
    } catch (err) {
      res.status(404).json({
        error: err instanceof Error ? err.message : 'Unable to compute spend.',
      });
    }
  });

  app.get('/api/groups/:groupId/members/:memberId/claims', requireAuth, async (req, res) => {
    const groupId = String(req.params.groupId).toUpperCase();
    const memberId = String(req.params.memberId);

    if (!canAccessGroup(req.user!, groupId)) {
      res.status(403).json({ error: 'Access denied to this group.' });
      return;
    }

    const detail = await getMemberClaimsDrilldown(prisma, groupId, memberId);
    if (!detail) {
      res.status(404).json({ error: 'Member not found in this group.' });
      return;
    }

    res.json(detail);
  });

  // ── Alerts ────────────────────────────────────────────────────────────────

  app.get('/api/alerts', requireAuth, async (req, res) => {
    const user = req.user!;
    const statusParam = req.query.status ? String(req.query.status) : undefined;
    const groupIdParam = req.query.groupId
      ? String(req.query.groupId).toUpperCase()
      : undefined;

    if (groupIdParam && !canAccessGroup(user, groupIdParam)) {
      res.status(403).json({ error: 'Access denied to this group.' });
      return;
    }

    const where: {
      groupId?: string | { in: string[] };
      status?: AlertStatus;
    } = {};

    if (groupIdParam) {
      where.groupId = groupIdParam;
    } else if (user.role === 'broker') {
      where.groupId = { in: user.groupIds };
    }

    if (statusParam === 'open' || statusParam === 'acknowledged') {
      where.status = statusParam;
    }

    const alerts = await prisma.alert.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      include: {
        group: { select: { name: true } },
        policy: { select: { policyStart: true, policyEnd: true } },
        acknowledgedBy: { select: { name: true, email: true } },
        triggeredByUpload: { select: { filename: true } },
      },
    });

    // Attach member names for display
    const memberKeys = alerts.map((a) => ({
      groupId: a.groupId,
      memberId: a.memberId,
    }));
    const members =
      memberKeys.length > 0
        ? await prisma.member.findMany({
            where: { OR: memberKeys },
            select: { groupId: true, memberId: true, firstName: true, lastName: true },
          })
        : [];
    const memberNameMap = new Map(
      members.map((m) => [`${m.groupId}::${m.memberId}`, `${m.firstName} ${m.lastName}`]),
    );

    res.json({
      alerts: alerts.map((a) => ({
        id: a.id,
        groupId: a.groupId,
        groupName: a.group.name,
        memberId: a.memberId,
        memberName: memberNameMap.get(`${a.groupId}::${a.memberId}`) ?? a.memberId,
        policyId: a.policyId,
        policyStart: formatUtcDate(a.policy.policyStart),
        policyEnd: formatUtcDate(a.policy.policyEnd),
        thresholdPct: a.thresholdPct,
        status: a.status,
        spendAtTrigger: a.spendAtTrigger.toFixed(2),
        deductibleAtTrigger: a.deductibleAtTrigger.toFixed(2),
        triggeredByFilename: a.triggeredByUpload?.filename ?? null,
        createdAt: a.createdAt.toISOString(),
        acknowledgedAt: a.acknowledgedAt?.toISOString() ?? null,
        acknowledgedBy: a.acknowledgedBy
          ? { name: a.acknowledgedBy.name, email: a.acknowledgedBy.email }
          : null,
        ackNote: a.ackNote,
      })),
    });
  });

  const ackSchema = z.object({
    note: z.string().trim().min(1, 'Acknowledgement note is required.').max(1000),
  });

  app.post('/api/alerts/:alertId/acknowledge', requireAuth, requireAnalyst, async (req, res) => {
    const alertId = Number(req.params.alertId);
    if (!Number.isInteger(alertId) || alertId <= 0) {
      res.status(400).json({ error: 'Invalid alert ID.' });
      return;
    }

    const parsed = ackSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Note is required.' });
      return;
    }

    const existing = await prisma.alert.findUnique({ where: { id: alertId } });
    if (!existing) {
      res.status(404).json({ error: 'Alert not found.' });
      return;
    }

    if (existing.status === 'acknowledged') {
      res.status(409).json({ error: 'Alert has already been acknowledged.' });
      return;
    }

    const updated = await prisma.alert.update({
      where: { id: alertId },
      data: {
        status: 'acknowledged',
        ackNote: parsed.data.note,
        acknowledgedById: req.user!.id,
        acknowledgedAt: new Date(),
      },
      include: {
        acknowledgedBy: { select: { name: true, email: true } },
      },
    });

    res.json({
      alert: {
        id: updated.id,
        status: updated.status,
        ackNote: updated.ackNote,
        acknowledgedAt: updated.acknowledgedAt?.toISOString() ?? null,
        acknowledgedBy: updated.acknowledgedBy,
      },
    });
  });

  // ── Claim File Uploads (Analyst only) ─────────────────────────────────────

  app.post(
    '/api/uploads',
    requireAuth,
    requireAnalyst,
    upload.single('file'),
    async (req, res) => {
      if (!req.file) {
        res.status(400).json({ error: 'CSV file is required (multipart field "file").' });
        return;
      }

      const content = req.file.buffer.toString('utf-8');
      const groupIdOverride =
        typeof req.body?.groupId === 'string' && req.body.groupId.trim()
          ? req.body.groupId.trim()
          : undefined;

      try {
        const summary = await ingestClaimsFile(prisma, {
          filename: req.file.originalname,
          content,
          uploadedById: req.user!.id,
          groupIdOverride,
        });
        res.status(201).json(summary);
      } catch (err) {
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Failed to ingest claim file.',
        });
      }
    },
  );

  app.get('/api/uploads', requireAuth, requireAnalyst, async (_req, res) => {
    const uploads = await prisma.claimUpload.findMany({
      orderBy: [{ uploadedAt: 'desc' }, { id: 'desc' }],
      include: {
        group: { select: { name: true } },
        uploadedBy: { select: { name: true, email: true } },
        errors: {
          orderBy: { rowNumber: 'asc' },
        },
      },
    });

    res.json({
      uploads: uploads.map((u) => ({
        id: u.id,
        groupId: u.groupId,
        groupName: u.group.name,
        filename: u.filename,
        layoutDetected: u.layoutDetected,
        uploadedBy: u.uploadedBy,
        uploadedAt: u.uploadedAt.toISOString(),
        rowsTotal: u.rowsTotal,
        rowsAccepted: u.rowsAccepted,
        rowsSkippedOlder: u.rowsSkippedOlder,
        rowsSkippedDuplicate: u.rowsSkippedDuplicate,
        rowsRejected: u.rowsRejected,
        errors: u.errors.map((e) => ({
          rowNumber: e.rowNumber,
          reason: e.reason,
          rawRow: e.rawRow,
        })),
      })),
    });
  });

  // ── Analyst: Policies & Lasers ──────────────────────────────────────────

  app.get('/api/policies', requireAuth, requireAnalyst, async (_req, res) => {
    const [policies, lasers, members] = await Promise.all([
      prisma.policy.findMany({
        orderBy: [{ groupId: 'asc' }, { policyStart: 'desc' }],
        include: {
          group: {
            select: {
              id: true,
              name: true,
              _count: { select: { members: true } },
            },
          },
          _count: { select: { currentClaims: true, alerts: true } },
        },
      }),
      prisma.laser.findMany({
        orderBy: [{ groupId: 'asc' }, { policyStart: 'desc' }, { memberId: 'asc' }],
        include: { group: { select: { name: true } } },
      }),
      prisma.member.findMany({
        select: { groupId: true, memberId: true, firstName: true, lastName: true, relationship: true },
      }),
    ]);

    const memberMap = new Map(
      members.map((m) => [`${m.groupId}::${m.memberId}`, m]),
    );
    const policyMap = new Map(
      policies.map((p) => [`${p.groupId}::${formatUtcDate(p.policyStart)}`, p]),
    );
    const laserCountByPolicy = new Map<string, number>();
    for (const l of lasers) {
      const key = `${l.groupId}::${formatUtcDate(l.policyStart)}`;
      laserCountByPolicy.set(key, (laserCountByPolicy.get(key) ?? 0) + 1);
    }

    res.json({
      policies: policies.map((p) => {
        const start = formatUtcDate(p.policyStart);
        return {
          id: p.id,
          groupId: p.groupId,
          groupName: p.group.name,
          policyStart: start,
          policyEnd: formatUtcDate(p.policyEnd),
          specificDeductible: p.specificDeductible.toFixed(2),
          memberCount: p.group._count.members,
          claimCount: p._count.currentClaims,
          alertCount: p._count.alerts,
          laserCount: laserCountByPolicy.get(`${p.groupId}::${start}`) ?? 0,
        };
      }),
      lasers: lasers.map((l) => {
        const start = formatUtcDate(l.policyStart);
        const member = memberMap.get(`${l.groupId}::${l.memberId}`);
        const policy = policyMap.get(`${l.groupId}::${start}`);
        return {
          id: l.id,
          groupId: l.groupId,
          groupName: l.group.name,
          memberId: l.memberId,
          memberName: member ? `${member.firstName} ${member.lastName}` : l.memberId,
          relationship: member?.relationship ?? 'Unknown',
          policyStart: start,
          baseDeductible: policy ? policy.specificDeductible.toFixed(2) : null,
          specificDeductible: l.specificDeductible.toFixed(2),
        };
      }),
    });
  });

  const laserSchema = z.object({
    groupId: z.string().trim().min(1),
    memberId: z.string().trim().min(1),
    policyStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format.'),
    specificDeductible: z.number().positive('Deductible must be greater than zero.'),
  });

  app.post('/api/lasers', requireAuth, requireAnalyst, async (req, res) => {
    const parsed = laserSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid laser payload.' });
      return;
    }

    const groupId = parsed.data.groupId.toUpperCase();
    const memberId = parsed.data.memberId.toUpperCase();
    const policyStart = new Date(`${parsed.data.policyStart}T00:00:00.000Z`);

    const member = await prisma.member.findUnique({
      where: { groupId_memberId: { groupId, memberId } },
    });
    if (!member) {
      res.status(404).json({ error: `Member ${memberId} not found in group ${groupId}.` });
      return;
    }

    const policy = await prisma.policy.findUnique({
      where: { groupId_policyStart: { groupId, policyStart } },
    });
    if (!policy) {
      res.status(404).json({ error: `Policy starting ${parsed.data.policyStart} not found for group ${groupId}.` });
      return;
    }

    const laser = await prisma.laser.upsert({
      where: {
        groupId_memberId_policyStart: { groupId, memberId, policyStart },
      },
      update: {
        specificDeductible: parsed.data.specificDeductible,
      },
      create: {
        groupId,
        memberId,
        policyStart,
        specificDeductible: parsed.data.specificDeductible,
      },
    });

    res.status(201).json({
      laser: {
        id: laser.id,
        groupId: laser.groupId,
        memberId: laser.memberId,
        policyStart: formatUtcDate(laser.policyStart),
        specificDeductible: laser.specificDeductible.toFixed(2),
      },
    });
  });

  app.delete('/api/lasers/:laserId', requireAuth, requireAnalyst, async (req, res) => {
    const laserId = Number(req.params.laserId);
    if (!Number.isInteger(laserId) || laserId <= 0) {
      res.status(400).json({ error: 'Invalid laser ID.' });
      return;
    }

    const existing = await prisma.laser.findUnique({ where: { id: laserId } });
    if (!existing) {
      res.status(404).json({ error: 'Laser override not found.' });
      return;
    }

    await prisma.laser.delete({ where: { id: laserId } });
    res.json({ ok: true });
  });

  // ── Analyst: Claims Explorer ──────────────────────────────────────────────

  app.get('/api/claims', requireAuth, requireAnalyst, async (req, res) => {
    const groupIdParam = req.query.groupId
      ? String(req.query.groupId).toUpperCase()
      : undefined;
    const statusParam = req.query.status ? String(req.query.status).toUpperCase() : undefined;
    const adjustedOnly = req.query.adjustedOnly === 'true';
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';

    const where: {
      groupId?: string;
      status?: ClaimStatus;
      version?: { gt: number };
    } = {};

    if (groupIdParam) where.groupId = groupIdParam;
    if (statusParam === 'PAID' || statusParam === 'REVERSED') {
      where.status = statusParam;
    }
    if (adjustedOnly) {
      where.version = { gt: 1 };
    }

    const [claims, members] = await Promise.all([
      prisma.currentClaim.findMany({
        where,
        orderBy: [{ paidDate: 'desc' }, { effectiveAmount: 'desc' }],
        include: {
          group: { select: { name: true } },
          policy: { select: { policyStart: true, policyEnd: true } },
        },
      }),
      prisma.member.findMany({
        select: { groupId: true, memberId: true, firstName: true, lastName: true, relationship: true },
      }),
    ]);

    const memberMap = new Map(
      members.map((m) => [`${m.groupId}::${m.memberId}`, m]),
    );

    const mapped = claims.map((c) => {
      const member = memberMap.get(`${c.groupId}::${c.memberId}`);
      return {
        groupId: c.groupId,
        groupName: c.group.name,
        claimId: c.claimId,
        version: c.version,
        memberId: c.memberId,
        memberName: member ? `${member.firstName} ${member.lastName}` : c.memberId,
        relationship: member?.relationship ?? 'Unknown',
        policyLabel: c.policy
          ? `${formatUtcDate(c.policy.policyStart)} → ${formatUtcDate(c.policy.policyEnd)}`
          : null,
        serviceDate: formatUtcDate(c.serviceDate),
        paidDate: formatUtcDate(c.paidDate),
        paidAmount: c.paidAmount.toFixed(2),
        effectiveAmount: c.effectiveAmount.toFixed(2),
        status: c.status,
        diagnosisCode: c.diagnosisCode,
      };
    });

    const filtered = search
      ? mapped.filter(
          (c) =>
            c.claimId.toLowerCase().includes(search) ||
            c.memberId.toLowerCase().includes(search) ||
            c.memberName.toLowerCase().includes(search) ||
            (c.diagnosisCode ?? '').toLowerCase().includes(search),
        )
      : mapped;

    const totalEffectiveSpend = filtered.reduce((sum, c) => sum + Number(c.effectiveAmount), 0);

    res.json({
      summary: {
        totalCount: filtered.length,
        paidCount: filtered.filter((c) => c.status === 'PAID').length,
        reversedCount: filtered.filter((c) => c.status === 'REVERSED').length,
        adjustedCount: filtered.filter((c) => c.version > 1).length,
        totalEffectiveSpend: totalEffectiveSpend.toFixed(2),
      },
      claims: filtered.slice(0, 250),
    });
  });

  // ── Analyst: Reports & Aggregations ───────────────────────────────────────

  app.get('/api/reports/summary', requireAuth, requireAnalyst, async (req, res) => {
    const groupIdParam = req.query.groupId
      ? String(req.query.groupId).toUpperCase()
      : undefined;

    const groupWhere = groupIdParam ? { id: groupIdParam } : {};
    const claimWhere = groupIdParam ? { groupId: groupIdParam } : {};

    const [groups, policies, lasers, claims, versionCount] = await Promise.all([
      prisma.group.findMany({
        where: groupWhere,
        orderBy: { id: 'asc' },
        include: {
          _count: {
            select: {
              members: true,
              alerts: { where: { status: 'open' } },
            },
          },
        },
      }),
      prisma.policy.findMany({
        where: groupIdParam ? { groupId: groupIdParam } : {},
      }),
      prisma.laser.findMany({
        where: groupIdParam ? { groupId: groupIdParam } : {},
      }),
      prisma.currentClaim.findMany({
        where: claimWhere,
      }),
      prisma.claimVersion.count({
        where: claimWhere,
      }),
    ]);

    const policyById = new Map(policies.map((p) => [p.id, p]));
    const laserByKey = new Map(
      lasers.map((l) => [
        `${l.groupId}::${l.memberId}::${formatUtcDate(l.policyStart)}`,
        Number(l.specificDeductible),
      ]),
    );

    const spendByMemberPolicy = new Map<string, { groupId: string; deductible: number; spend: number }>();
    const monthlyMap = new Map<string, { month: string; spend: number; claimCount: number }>();
    const diagnosisMap = new Map<string, { code: string; spend: number; claimCount: number }>();
    const groupSpendMap = new Map<string, { spend: number; excess: number; paidClaims: number; reversedClaims: number; stopLossHits: number }>();

    for (const g of groups) {
      groupSpendMap.set(g.id, {
        spend: 0,
        excess: 0,
        paidClaims: 0,
        reversedClaims: 0,
        stopLossHits: 0,
      });
    }

    let totalSpend = 0;
    let totalPaidClaims = 0;
    let totalReversedClaims = 0;

    for (const c of claims) {
      const amount = Number(c.effectiveAmount);
      const gs = groupSpendMap.get(c.groupId);

      if (c.status === 'PAID') {
        totalPaidClaims += 1;
        totalSpend += amount;
        if (gs) {
          gs.paidClaims += 1;
          gs.spend += amount;
        }

        const month = formatUtcDate(c.paidDate).slice(0, 7);
        const mEntry = monthlyMap.get(month) ?? { month, spend: 0, claimCount: 0 };
        mEntry.spend += amount;
        mEntry.claimCount += 1;
        monthlyMap.set(month, mEntry);

        const code = c.diagnosisCode?.trim() || 'UNSPECIFIED';
        const dEntry = diagnosisMap.get(code) ?? { code, spend: 0, claimCount: 0 };
        dEntry.spend += amount;
        dEntry.claimCount += 1;
        diagnosisMap.set(code, dEntry);

        if (c.policyId) {
          const policy = policyById.get(c.policyId);
          if (policy) {
            const pStart = formatUtcDate(policy.policyStart);
            const laserDed = laserByKey.get(`${c.groupId}::${c.memberId}::${pStart}`);
            const deductible = laserDed ?? Number(policy.specificDeductible);
            const mpKey = `${c.groupId}::${c.memberId}::${c.policyId}`;
            const mp = spendByMemberPolicy.get(mpKey) ?? {
              groupId: c.groupId,
              deductible,
              spend: 0,
            };
            mp.spend += amount;
            spendByMemberPolicy.set(mpKey, mp);
          }
        }
      } else {
        totalReversedClaims += 1;
        if (gs) gs.reversedClaims += 1;
      }
    }

    let totalExcess = 0;
    let stopLossHitCount = 0;
    for (const mp of spendByMemberPolicy.values()) {
      if (mp.spend >= mp.deductible) {
        stopLossHitCount += 1;
        const excess = mp.spend - mp.deductible;
        totalExcess += excess;
        const gs = groupSpendMap.get(mp.groupId);
        if (gs) {
          gs.excess += excess;
          gs.stopLossHits += 1;
        }
      }
    }

    const monthlyTrend = Array.from(monthlyMap.values())
      .sort((a, b) => a.month.localeCompare(b.month))
      .map((m) => ({
        month: m.month,
        spend: m.spend.toFixed(2),
        claimCount: m.claimCount,
      }));

    const topDiagnoses = Array.from(diagnosisMap.values())
      .sort((a, b) => b.spend - a.spend)
      .slice(0, 8)
      .map((d) => ({
        code: d.code,
        spend: d.spend.toFixed(2),
        claimCount: d.claimCount,
        sharePct: totalSpend > 0 ? Number(((d.spend / totalSpend) * 100).toFixed(1)) : 0,
      }));

    const groupBreakdown = groups.map((g) => {
      const gs = groupSpendMap.get(g.id)!;
      return {
        groupId: g.id,
        groupName: g.name,
        memberCount: g._count.members,
        openAlertCount: g._count.alerts,
        paidClaims: gs.paidClaims,
        reversedClaims: gs.reversedClaims,
        stopLossHits: gs.stopLossHits,
        spend: gs.spend.toFixed(2),
        excess: gs.excess.toFixed(2),
      };
    });

    res.json({
      totals: {
        totalSpend: totalSpend.toFixed(2),
        totalExcess: totalExcess.toFixed(2),
        totalPaidClaims,
        totalReversedClaims,
        totalVersions: versionCount,
        stopLossHitCount,
      },
      monthlyTrend,
      topDiagnoses,
      groupBreakdown,
    });
  });

  // ── Analyst: Members Directory ────────────────────────────────────────────

  app.get('/api/members', requireAuth, requireAnalyst, async (req, res) => {
    const groupIdParam = req.query.groupId
      ? String(req.query.groupId).toUpperCase()
      : undefined;
    const relationshipParam = req.query.relationship
      ? String(req.query.relationship).trim().toLowerCase()
      : undefined;
    const laseredOnly = req.query.laseredOnly === 'true';
    const search =
      typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';

    const where = groupIdParam ? { groupId: groupIdParam } : {};

    const [members, lasers, claims, openAlerts] = await Promise.all([
      prisma.member.findMany({
        where,
        orderBy: [{ groupId: 'asc' }, { memberId: 'asc' }],
        include: { group: { select: { name: true } } },
      }),
      prisma.laser.findMany({
        where,
        orderBy: { policyStart: 'desc' },
      }),
      prisma.currentClaim.findMany({
        where,
        select: { groupId: true, memberId: true, status: true, effectiveAmount: true },
      }),
      prisma.alert.findMany({
        where: { ...where, status: 'open' },
        select: { groupId: true, memberId: true },
      }),
    ]);

    const laserMap = new Map<string, string>();
    for (const l of lasers) {
      const key = `${l.groupId}::${l.memberId}`;
      if (!laserMap.has(key)) {
        laserMap.set(key, l.specificDeductible.toFixed(2));
      }
    }

    const claimStats = new Map<string, { count: number; paidSpend: number }>();
    for (const c of claims) {
      const key = `${c.groupId}::${c.memberId}`;
      const cur = claimStats.get(key) ?? { count: 0, paidSpend: 0 };
      cur.count += 1;
      if (c.status === 'PAID') {
        cur.paidSpend += Number(c.effectiveAmount);
      }
      claimStats.set(key, cur);
    }

    const openAlertMap = new Map<string, number>();
    for (const a of openAlerts) {
      const key = `${a.groupId}::${a.memberId}`;
      openAlertMap.set(key, (openAlertMap.get(key) ?? 0) + 1);
    }

    const allMapped = members.map((m) => {
      const key = `${m.groupId}::${m.memberId}`;
      const stats = claimStats.get(key) ?? { count: 0, paidSpend: 0 };
      const laserDed = laserMap.get(key) ?? null;
      return {
        groupId: m.groupId,
        groupName: m.group.name,
        memberId: m.memberId,
        firstName: m.firstName,
        lastName: m.lastName,
        dateOfBirth: formatUtcDate(m.dateOfBirth),
        relationship: m.relationship,
        isLasered: laserDed !== null,
        laserDeductible: laserDed,
        claimCount: stats.count,
        totalPaidSpend: stats.paidSpend.toFixed(2),
        openAlertCount: openAlertMap.get(key) ?? 0,
      };
    });

    const filtered = allMapped.filter((m) => {
      if (relationshipParam && m.relationship.toLowerCase() !== relationshipParam) {
        return false;
      }
      if (laseredOnly && !m.isLasered) {
        return false;
      }
      if (search) {
        const fullName = `${m.firstName} ${m.lastName}`.toLowerCase();
        return (
          m.memberId.toLowerCase().includes(search) ||
          fullName.includes(search) ||
          m.relationship.toLowerCase().includes(search)
        );
      }
      return true;
    });

    res.json({
      summary: {
        totalMembers: allMapped.length,
        employeeCount: allMapped.filter((m) => m.relationship.toLowerCase() === 'employee').length,
        dependentCount: allMapped.filter((m) => m.relationship.toLowerCase() !== 'employee').length,
        laseredCount: allMapped.filter((m) => m.isLasered).length,
      },
      members: filtered,
    });
  });

  // Fallback error handler
  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    console.error('Unhandled API error:', err);
    res.status(500).json({ error: err.message || 'Internal server error.' });
  });

  return app;
}
