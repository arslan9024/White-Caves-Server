/* eslint-disable no-console, @typescript-eslint/no-explicit-any */
import { PrismaClient } from '@prisma/client';

const DEFAULT_PASSWORD = process.env.SEED_PASSWORD || 'password123';

export async function seedUsers(prisma: PrismaClient, hashPassword: (pw: string) => Promise<string>) {
  console.log('👤 Creating users...');
  const defaultHash = await hashPassword(DEFAULT_PASSWORD);

  // Primary super user — Managing Director (real account, do NOT duplicate)
  const managingDirector = await prisma.user.upsert({
    where: { email: 'arslanmalikgoraha@gmail.com' },
    update: {
      name: 'Arslan Malik',
      role: 'managing_director',
      phone: '+971501234000',
      department: 'Executive',
      status: 'active',
      passwordHash: defaultHash,
    },
    create: {
      email: 'arslanmalikgoraha@gmail.com',
      name: 'Arslan Malik',
      role: 'managing_director',
      phone: '+971501234000',
      department: 'Executive',
      status: 'active',
      passwordHash: defaultHash,
    },
  });

  // Phase 2 portal demo users
  await prisma.user.upsert({
    where: { email: 'landlord@whitecaves.ae' },
    update: {
      name: 'Faisal Al Nuaimi',
      role: 'landlord',
      phone: '+971509991111',
      department: 'Client',
      status: 'active',
      passwordHash: defaultHash,
    },
    create: {
      email: 'landlord@whitecaves.ae',
      name: 'Faisal Al Nuaimi',
      role: 'landlord',
      phone: '+971509991111',
      department: 'Client',
      status: 'active',
      passwordHash: defaultHash,
    },
  });

  await prisma.user.upsert({
    where: { email: 'tenant@whitecaves.ae' },
    update: {
      name: 'David Park',
      role: 'tenant',
      phone: '+971508765432',
      department: 'Client',
      status: 'active',
      passwordHash: defaultHash,
    },
    create: {
      email: 'tenant@whitecaves.ae',
      name: 'David Park',
      role: 'tenant',
      phone: '+971508765432',
      department: 'Client',
      status: 'active',
      passwordHash: defaultHash,
    },
  });

  const agents = await Promise.all([
    prisma.user.upsert({
      where: { email: 'clara@whitecaves.ae' },
      update: {},
      create: {
        email: 'clara@whitecaves.ae',
        name: 'Clara Mendez',
        role: 'agent',
        phone: '+971502345678',
        department: 'Sales',
        status: 'active',
        passwordHash: defaultHash,
      },
    }),
    prisma.user.upsert({
      where: { email: 'mary@whitecaves.ae' },
      update: {},
      create: {
        email: 'mary@whitecaves.ae',
        name: 'Mary Thompson',
        role: 'agent',
        phone: '+971503456789',
        department: 'Inventory',
        status: 'active',
        passwordHash: defaultHash,
      },
    }),
    prisma.user.upsert({
      where: { email: 'sophia@whitecaves.ae' },
      update: {},
      create: {
        email: 'sophia@whitecaves.ae',
        name: 'Sophia Chen',
        role: 'agent',
        phone: '+971504567890',
        department: 'Sales',
        status: 'active',
        passwordHash: defaultHash,
      },
    }),
    prisma.user.upsert({
      where: { email: 'daisy@whitecaves.ae' },
      update: {},
      create: {
        email: 'daisy@whitecaves.ae',
        name: 'Daisy Patel',
        role: 'agent',
        phone: '+971505678901',
        department: 'Leasing',
        status: 'active',
        passwordHash: defaultHash,
      },
    }),
    prisma.user.upsert({
      where: { email: 'theodora@whitecaves.ae' },
      update: {},
      create: {
        email: 'theodora@whitecaves.ae',
        name: 'Theodora Bianchi',
        role: 'agent',
        phone: '+971506789012',
        department: 'Finance',
        status: 'active',
        passwordHash: defaultHash,
      },
    }),
  ]);

  const mrJerry = await prisma.user.upsert({
    where: { email: 'agent.two.whitecaves@gmail.com' },
    update: {
      name: 'Mr. Jerry',
      role: 'CAPTAIN',
      roles: ['CAPTAIN', 'ROLE-DH2-CAPTAIN'],
      preferredPortal: 'captain',
      department: 'DAMAC Hills 2',
      status: 'active',
    },
    create: {
      email: 'agent.two.whitecaves@gmail.com',
      name: 'Mr. Jerry',
      role: 'CAPTAIN',
      roles: ['CAPTAIN', 'ROLE-DH2-CAPTAIN'],
      preferredPortal: 'captain',
      phone: '+971500000001',
      department: 'DAMAC Hills 2',
      status: 'active',
      passwordHash: defaultHash,
    },
  });

  await prisma.userDashboardPreference.upsert({
    where: { userId: mrJerry.id },
    update: {
      layout: JSON.stringify({
        commissionSplit: 0.50,
        captainTargetSplit: 0.70,
        monthlyTargetAed: 10000,
        annualTargetAed: 120000,
        minSquadSize: 3,
        maxSquadSize: 9,
        squadCount: 0,
        monthlyCommissionAed: 0,
        monthlyWarmLeads: 0,
        annualWarmLeads: 0,
      }),
    },
    create: {
      userId: mrJerry.id,
      role: 'CAPTAIN',
      widgets: '[]',
      layout: JSON.stringify({
        commissionSplit: 0.50,
        captainTargetSplit: 0.70,
        monthlyTargetAed: 10000,
        annualTargetAed: 120000,
        minSquadSize: 3,
        maxSquadSize: 9,
        squadCount: 0,
        monthlyCommissionAed: 0,
        monthlyWarmLeads: 0,
        annualWarmLeads: 0,
      }),
    },
  });

  const imran = await prisma.user.upsert({
    where: { email: 'white.caves.dubai@gmail.com' },
    update: {
      name: 'Imran',
      role: 'ACTING_CAPTAIN',
      roles: ['ACTING_CAPTAIN', 'ROLE-DH2-ACTING-CAPTAIN'],
      preferredPortal: 'captain',
      department: 'DAMAC Hills 2',
      status: 'active',
    },
    create: {
      email: 'white.caves.dubai@gmail.com',
      name: 'Imran',
      role: 'ACTING_CAPTAIN',
      roles: ['ACTING_CAPTAIN', 'ROLE-DH2-ACTING-CAPTAIN'],
      preferredPortal: 'captain',
      phone: '+971554206562',
      department: 'DAMAC Hills 2',
      status: 'active',
      passwordHash: defaultHash,
    },
  });

  const totalUsers = agents.length + 5;
  console.log(
    `  ✅ ${totalUsers} users created (1 managing_director + 1 landlord + 1 tenant + 1 captain + 1 acting_captain (${imran.email}) + ${agents.length} agents)`
  );

  return { managingDirector, landlord, tenantUser, agents, totalUsers };
}
