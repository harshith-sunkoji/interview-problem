import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';
import { createApp } from '../src/app';
import { ingestClaimsFile } from '../src/services/ingestion';
import { getMemberSpendForPolicy } from '../src/services/spend';

const prisma = new PrismaClient();
const app = createApp();

let analystToken = '';
let brokerAToken = '';
let brokerBToken = '';
let analystId = 0;
let gaPolicyId = 0;
let gbPolicy1Id = 0;
let dbAvailable = true;

async function resetDb() {
  await prisma.alert.deleteMany();
  await prisma.claimUploadError.deleteMany();
  await prisma.claimVersion.deleteMany();
  await prisma.currentClaim.deleteMany();
  await prisma.claimUpload.deleteMany();
  await prisma.laser.deleteMany();
  await prisma.member.deleteMany();
  await prisma.policy.deleteMany();
  await prisma.userGroup.deleteMany();
  await prisma.user.deleteMany();
  await prisma.group.deleteMany();
}

async function seedMinimalFixtures() {
  await prisma.group.createMany({
    data: [
      { id: 'GA', name: 'Group A' },
      { id: 'GB', name: 'Group B' },
    ],
  });

  const gaPolicy = await prisma.policy.create({
    data: {
      groupId: 'GA',
      policyStart: new Date('2026-01-01T00:00:00.000Z'),
      policyEnd: new Date('2026-12-31T00:00:00.000Z'),
      specificDeductible: '50000.00',
    },
  });
  gaPolicyId = gaPolicy.id;

  const gbPolicy1 = await prisma.policy.create({
    data: {
      groupId: 'GB',
      policyStart: new Date('2025-07-01T00:00:00.000Z'),
      policyEnd: new Date('2026-06-30T00:00:00.000Z'),
      specificDeductible: '75000.00',
    },
  });
  gbPolicy1Id = gbPolicy1.id;

  await prisma.policy.create({
    data: {
      groupId: 'GB',
      policyStart: new Date('2026-07-01T00:00:00.000Z'),
      policyEnd: new Date('2027-06-30T00:00:00.000Z'),
      specificDeductible: '80000.00',
    },
  });

  await prisma.member.createMany({
    data: [
      {
        groupId: 'GA',
        memberId: 'A-0001',
        firstName: 'Alice',
        lastName: 'Smith',
        dateOfBirth: new Date('1990-01-01T00:00:00.000Z'),
        relationship: 'Employee',
      },
      {
        groupId: 'GA',
        memberId: 'A-0007',
        firstName: 'Hannah',
        lastName: 'Lopez',
        dateOfBirth: new Date('1971-10-19T00:00:00.000Z'),
        relationship: 'Spouse',
      },
      {
        groupId: 'GB',
        memberId: 'B-0001',
        firstName: 'Bob',
        lastName: 'Jones',
        dateOfBirth: new Date('1985-05-05T00:00:00.000Z'),
        relationship: 'Employee',
      },
    ],
  });

  // Laser for A-0007 in GA: $120,000 instead of $50,000
  await prisma.laser.create({
    data: {
      groupId: 'GA',
      memberId: 'A-0007',
      policyStart: new Date('2026-01-01T00:00:00.000Z'),
      specificDeductible: '120000.00',
    },
  });

  const hash = await bcrypt.hash('Password123!', 4);
  const analyst = await prisma.user.create({
    data: {
      email: 'analyst@example.test',
      name: 'Analyst',
      passwordHash: hash,
      role: 'analyst',
    },
  });
  analystId = analyst.id;

  const brokerA = await prisma.user.create({
    data: {
      email: 'broker.a@example.test',
      name: 'Broker A',
      passwordHash: hash,
      role: 'broker',
      userGroups: { create: [{ groupId: 'GA' }] },
    },
  });

  const brokerB = await prisma.user.create({
    data: {
      email: 'broker.b@example.test',
      name: 'Broker B',
      passwordHash: hash,
      role: 'broker',
      userGroups: { create: [{ groupId: 'GB' }] },
    },
  });

  const aLogin = await request(app)
    .post('/api/auth/login')
    .send({ email: analyst.email, password: 'Password123!' });
  analystToken = aLogin.body.token;

  const baLogin = await request(app)
    .post('/api/auth/login')
    .send({ email: brokerA.email, password: 'Password123!' });
  brokerAToken = baLogin.body.token;

  const bbLogin = await request(app)
    .post('/api/auth/login')
    .send({ email: brokerB.email, password: 'Password123!' });
  brokerBToken = bbLogin.body.token;
}

describe('claim ingestion, alerts, and RBAC (integration)', () => {
  beforeAll(async () => {
    try {
      await prisma.$queryRaw`SELECT 1`;
    } catch (err) {
      if (process.env.CI === 'true') {
        throw new Error(
          `PostgreSQL must be reachable in CI to run integration tests: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
      dbAvailable = false;
      console.warn('Skipping DB integration tests: PostgreSQL not reachable.');
    }
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  beforeEach(async () => {
    if (!dbAvailable) return;
    await resetDb();
    await seedMinimalFixtures();
  });

  it('enforces claim version rules, reversal, idempotency, and conflict rejection', async () => {
    if (!dbAvailable) return;

    // 1. Initial claim v1 ($30,000) + out-of-policy-year claim (12/2025)
    const file1 = [
      'Claim ID,Adj Seq,Member ID,Service Date,Paid Date,Paid Amount,Status,Diagnosis Code',
      'C1,1,A-0001,02/01/2026,02/10/2026,"30,000.00",PAID,I10',
      'C_OLD_YR,0,A-0001,12/15/2025,01/05/2026,"20,000.00",PAID,I10',
      'TRAILER,2,,,,"50,000.00",,',
    ].join('\n');

    const res1 = await ingestClaimsFile(prisma, {
      filename: 'GA_2026-02.csv',
      content: file1,
      uploadedById: analystId,
    });
    expect(res1.rowsAccepted).toBe(2);
    expect(res1.alertsCreated).toBe(1); // 50% threshold crossed ($30k / $50k = 60%)

    // 2. Identical resend -> no-op
    const resResend = await ingestClaimsFile(prisma, {
      filename: 'GA_2026-02_resend.csv',
      content: file1,
      uploadedById: analystId,
    });
    expect(resResend.rowsAccepted).toBe(0);
    expect(resResend.rowsSkippedDuplicate).toBe(2);
    expect(resResend.alertsCreated).toBe(0);

    // 3. Older version (v0) arrives late -> ignored for current_claims
    const fileOlder = [
      'Claim ID,Adj Seq,Member ID,Service Date,Paid Date,Paid Amount,Status,Diagnosis Code',
      'C1,0,A-0001,02/01/2026,02/05/2026,"99,000.00",PAID,I10',
    ].join('\n');
    const resOlder = await ingestClaimsFile(prisma, {
      filename: 'GA_2026-03.csv',
      content: fileOlder,
      uploadedById: analystId,
    });
    expect(resOlder.rowsSkippedOlder).toBe(1);

    let spend = await getMemberSpendForPolicy(prisma, 'GA', gaPolicyId);
    let a1 = spend.find((m) => m.memberId === 'A-0001')!;
    expect(a1.spend).toBe('30000.00'); // Out-of-window claim excluded, v0 ignored

    // 4. Conflicting same version (v1 with different amount) -> rejected
    const fileConflict = [
      'Claim ID,Adj Seq,Member ID,Service Date,Paid Date,Paid Amount,Status,Diagnosis Code',
      'C1,1,A-0001,02/01/2026,02/10/2026,"31,000.00",PAID,I10',
    ].join('\n');
    const resConflict = await ingestClaimsFile(prisma, {
      filename: 'GA_2026-04.csv',
      content: fileConflict,
      uploadedById: analystId,
    });
    expect(resConflict.rowsRejected).toBe(1);
    expect(resConflict.errors[0].reason).toContain('Conflicting duplicate');

    // 4b. Conflicting same version (v1 differing only in diagnosis code) -> rejected
    const fileDiagConflict = [
      'Claim ID,Adj Seq,Member ID,Service Date,Paid Date,Paid Amount,Status,Diagnosis Code',
      'C1,1,A-0001,02/01/2026,02/10/2026,"30,000.00",PAID,E11.9',
    ].join('\n');
    const resDiagConflict = await ingestClaimsFile(prisma, {
      filename: 'GA_2026-04_diag.csv',
      content: fileDiagConflict,
      uploadedById: analystId,
    });
    expect(resDiagConflict.rowsRejected).toBe(1);
    expect(resDiagConflict.errors[0].reason).toContain('Conflicting duplicate');

    // 5. Higher version reverses C1 -> spend drops to $0, existing 50% alert stays!
    const fileRev = [
      'Claim ID,Adj Seq,Member ID,Service Date,Paid Date,Paid Amount,Status,Diagnosis Code',
      'C1,2,A-0001,02/01/2026,04/10/2026,"30,000.00",REVERSED,I10',
    ].join('\n');
    await ingestClaimsFile(prisma, {
      filename: 'GA_2026-05.csv',
      content: fileRev,
      uploadedById: analystId,
    });
    spend = await getMemberSpendForPolicy(prisma, 'GA', gaPolicyId);
    a1 = spend.find((m) => m.memberId === 'A-0001')!;
    expect(a1.spend).toBe('0.00');

    const alertsAfterRev = await prisma.alert.findMany({
      where: { groupId: 'GA', memberId: 'A-0001' },
    });
    expect(alertsAfterRev).toHaveLength(1);
    expect(alertsAfterRev[0].thresholdPct).toBe(50);

    // 6. Jump past 100% in one file ($60k) -> creates 75% and 100% only (NOT duplicate 50%)
    const fileJump = [
      'Claim ID,Adj Seq,Member ID,Service Date,Paid Date,Paid Amount,Status,Diagnosis Code',
      'C2,0,A-0001,05/01/2026,05/10/2026,"60,000.00",PAID,I10',
    ].join('\n');
    const resJump = await ingestClaimsFile(prisma, {
      filename: 'GA_2026-06.csv',
      content: fileJump,
      uploadedById: analystId,
    });
    expect(resJump.alertsCreated).toBe(2);

    spend = await getMemberSpendForPolicy(prisma, 'GA', gaPolicyId);
    a1 = spend.find((m) => m.memberId === 'A-0001')!;
    expect(a1.spend).toBe('60000.00');
    expect(a1.excess).toBe('10000.00');

    const allAlerts = await prisma.alert.findMany({
      where: { groupId: 'GA', memberId: 'A-0001' },
      orderBy: { thresholdPct: 'asc' },
    });
    expect(allAlerts.map((a) => a.thresholdPct)).toEqual([50, 75, 100]);
  });

  it('applies laser deductible override ($120k instead of $50k)', async () => {
    if (!dbAvailable) return;

    const file = [
      'Claim ID,Adj Seq,Member ID,Service Date,Paid Date,Paid Amount,Status,Diagnosis Code',
      'L1,0,A-0007,03/01/2026,03/10/2026,"55,000.00",PAID,I10',
    ].join('\n');

    const res = await ingestClaimsFile(prisma, {
      filename: 'GA_2026-03.csv',
      content: file,
      uploadedById: analystId,
    });
    // $55k is only 45.83% of $120k laser -> no alerts, no excess
    expect(res.alertsCreated).toBe(0);

    const spend = await getMemberSpendForPolicy(prisma, 'GA', gaPolicyId);
    const a7 = spend.find((m) => m.memberId === 'A-0007')!;
    expect(a7.isLasered).toBe(true);
    expect(a7.deductible).toBe('120000.00');
    expect(a7.excess).toBe('0.00');
  });

  it('enforces RBAC: broker.a cannot access Group B, uploads, or alert acknowledgement', async () => {
    if (!dbAvailable) return;

    // Seed a GB claim and alert so GB actually has data
    const gbFile = [
      '# TPA Two extract',
      'claim_number,version,member,dos,paid_dt,amount,claim_status',
      '9001,1,B-0001,2026-01-10,2026-01-20,"$80,000.00",P',
    ].join('\n');
    await ingestClaimsFile(prisma, {
      filename: 'GB_2026-01.csv',
      content: gbFile,
      uploadedById: analystId,
    });

    // Broker A can see GA only
    const groupsRes = await request(app)
      .get('/api/groups')
      .set('Authorization', `Bearer ${brokerAToken}`);
    expect(groupsRes.status).toBe(200);
    expect(groupsRes.body.groups.map((g: { id: string }) => g.id)).toEqual(['GA']);

    // Broker A CANNOT see GB spend or policies
    const gbSpendRes = await request(app)
      .get(`/api/groups/GB/spend?policyId=${gbPolicy1Id}`)
      .set('Authorization', `Bearer ${brokerAToken}`);
    expect(gbSpendRes.status).toBe(403);

    const gbPoliciesRes = await request(app)
      .get('/api/groups/GB/policies')
      .set('Authorization', `Bearer ${brokerAToken}`);
    expect(gbPoliciesRes.status).toBe(403);

    // Broker A listing alerts sees zero GB alerts
    const alertsRes = await request(app)
      .get('/api/alerts')
      .set('Authorization', `Bearer ${brokerAToken}`);
    expect(alertsRes.status).toBe(200);
    expect(alertsRes.body.alerts).toHaveLength(0);

    // Broker B sees GB alerts
    const gbAlertsRes = await request(app)
      .get('/api/alerts')
      .set('Authorization', `Bearer ${brokerBToken}`);
    expect(gbAlertsRes.status).toBe(200);
    expect(gbAlertsRes.body.alerts.length).toBeGreaterThan(0);

    const gbAlertId = gbAlertsRes.body.alerts[0].id;

    // Broker A cannot acknowledge alerts (403)
    const ackBrokerRes = await request(app)
      .post(`/api/alerts/${gbAlertId}/acknowledge`)
      .set('Authorization', `Bearer ${brokerAToken}`)
      .send({ note: 'Unauthorized attempt' });
    expect(ackBrokerRes.status).toBe(403);

    // Broker A cannot upload claim files (403)
    const uploadBrokerRes = await request(app)
      .post('/api/uploads')
      .set('Authorization', `Bearer ${brokerAToken}`)
      .attach('file', Buffer.from(gbFile), 'GB_2026-02.csv');
    expect(uploadBrokerRes.status).toBe(403);

    // Analyst CAN acknowledge the alert with a note
    const ackAnalystRes = await request(app)
      .post(`/api/alerts/${gbAlertId}/acknowledge`)
      .set('Authorization', `Bearer ${analystToken}`)
      .send({ note: 'Case manager assigned' });
    expect(ackAnalystRes.status).toBe(200);
    expect(ackAnalystRes.body.alert.status).toBe('acknowledged');
    expect(ackAnalystRes.body.alert.ackNote).toBe('Case manager assigned');

    // Re-acknowledging an already acknowledged alert is rejected (409)
    const reAckRes = await request(app)
      .post(`/api/alerts/${gbAlertId}/acknowledge`)
      .set('Authorization', `Bearer ${analystToken}`)
      .send({ note: 'Trying to overwrite note' });
    expect(reAckRes.status).toBe(409);
  });
});
