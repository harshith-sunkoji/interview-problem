import fs from 'fs';
import path from 'path';
import { parse } from 'csv-parse/sync';
import bcrypt from 'bcryptjs';
import { PrismaClient, UserRole } from '@prisma/client';

const prisma = new PrismaClient();

function resolveDataDir(): string {
  const configured = process.env.DATA_DIR;
  if (configured) {
    return path.resolve(process.cwd(), configured);
  }
  const candidates = [
    path.resolve(__dirname, '../../../data'),
    path.resolve(process.cwd(), 'data'),
    '/app/data',
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  throw new Error(`Could not locate data/ directory. Tried: ${candidates.join(', ')}`);
}

function readCsv<T extends Record<string, string>>(filePath: string): T[] {
  const raw = fs.readFileSync(filePath, 'utf-8');
  return parse(raw, {
    columns: true,
    skip_empty_lines: true,
    trim: true,
    bom: true,
  }) as T[];
}

function toUtcDate(dateStr: string): Date {
  return new Date(`${dateStr.trim()}T00:00:00.000Z`);
}

async function main() {
  const dataDir = resolveDataDir();
  console.log(`Seeding reference data from ${dataDir}...`);

  // 1. Groups & Policies
  const policies = readCsv<{
    group_id: string;
    group_name: string;
    policy_start: string;
    policy_end: string;
    specific_deductible: string;
  }>(path.join(dataDir, 'policies.csv'));

  const seenGroups = new Map<string, string>();
  for (const row of policies) {
    seenGroups.set(row.group_id, row.group_name);
  }

  for (const [id, name] of seenGroups) {
    await prisma.group.upsert({
      where: { id },
      update: { name },
      create: { id, name },
    });
  }

  for (const row of policies) {
    const policyStart = toUtcDate(row.policy_start);
    const policyEnd = toUtcDate(row.policy_end);
    await prisma.policy.upsert({
      where: {
        groupId_policyStart: {
          groupId: row.group_id,
          policyStart,
        },
      },
      update: {
        policyEnd,
        specificDeductible: row.specific_deductible,
      },
      create: {
        groupId: row.group_id,
        policyStart,
        policyEnd,
        specificDeductible: row.specific_deductible,
      },
    });
  }

  // 2. Members
  const members = readCsv<{
    group_id: string;
    member_id: string;
    first_name: string;
    last_name: string;
    date_of_birth: string;
    relationship: string;
  }>(path.join(dataDir, 'members.csv'));

  for (const row of members) {
    await prisma.member.upsert({
      where: {
        groupId_memberId: {
          groupId: row.group_id,
          memberId: row.member_id,
        },
      },
      update: {
        firstName: row.first_name,
        lastName: row.last_name,
        dateOfBirth: toUtcDate(row.date_of_birth),
        relationship: row.relationship,
      },
      create: {
        groupId: row.group_id,
        memberId: row.member_id,
        firstName: row.first_name,
        lastName: row.last_name,
        dateOfBirth: toUtcDate(row.date_of_birth),
        relationship: row.relationship,
      },
    });
  }

  // 3. Lasers
  const lasers = readCsv<{
    group_id: string;
    member_id: string;
    policy_start: string;
    specific_deductible: string;
  }>(path.join(dataDir, 'lasers.csv'));

  for (const row of lasers) {
    const policyStart = toUtcDate(row.policy_start);
    await prisma.laser.upsert({
      where: {
        groupId_memberId_policyStart: {
          groupId: row.group_id,
          memberId: row.member_id,
          policyStart,
        },
      },
      update: {
        specificDeductible: row.specific_deductible,
      },
      create: {
        groupId: row.group_id,
        memberId: row.member_id,
        policyStart,
        specificDeductible: row.specific_deductible,
      },
    });
  }

  // 4. Users (from PERSONAS.md)
  const seedPassword = process.env.SEED_PASSWORD || 'Password123!';
  const passwordHash = await bcrypt.hash(seedPassword, 10);

  const users: Array<{
    email: string;
    name: string;
    role: UserRole;
    groups: string[];
  }> = [
    {
      email: 'analyst@example.test',
      name: 'Alex Analyst',
      role: 'analyst',
      groups: [],
    },
    {
      email: 'broker.a@example.test',
      name: 'Morgan Broker (Group A)',
      role: 'broker',
      groups: ['GA'],
    },
    {
      email: 'broker.b@example.test',
      name: 'Taylor Broker (Group B)',
      role: 'broker',
      groups: ['GB'],
    },
  ];

  for (const u of users) {
    const user = await prisma.user.upsert({
      where: { email: u.email },
      update: { name: u.name, role: u.role },
      create: {
        email: u.email,
        name: u.name,
        role: u.role,
        passwordHash,
      },
    });

    for (const groupId of u.groups) {
      await prisma.userGroup.upsert({
        where: {
          userId_groupId: {
            userId: user.id,
            groupId,
          },
        },
        update: {},
        create: {
          userId: user.id,
          groupId,
        },
      });
    }
  }

  console.log(
    `Seed complete: ${seenGroups.size} groups, ${policies.length} policies, ${members.length} members, ${lasers.length} lasers, ${users.length} users.`,
  );
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
