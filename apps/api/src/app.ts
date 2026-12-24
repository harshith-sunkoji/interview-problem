import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import bcrypt from 'bcryptjs';
import multer from 'multer';
import { z } from 'zod';
import { AlertStatus } from '@prisma/client';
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

  // Fallback error handler
  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    console.error('Unhandled API error:', err);
    res.status(500).json({ error: err.message || 'Internal server error.' });
  });

  return app;
}
