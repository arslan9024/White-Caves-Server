/* eslint-disable no-console, @typescript-eslint/no-explicit-any */
import { PrismaClient } from '@prisma/client';

export async function seedUsers(prisma: PrismaClient, hashPassword: (pw: string) => Promise<string>) {
  console.log('👤 Creating users...');
  const defaultHash = await hashPassword(DEFAULT_PASSWORD);

  // Primary super user — Managing Director (real account, do NOT duplicate)
  await prisma.user.upsert({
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

  // Seed owner account — dummy data only (not the primary super user)
  const owner = await prisma.user.upsert({
    where: { email: 'owner@whitecaves.ae' },
    update: {
      name: 'Ahmad Al-Rashid',
      role: 'owner',
      phone: '+971501234567',
      department: 'Executive',
      status: 'active',
      passwordHash: defaultHash,
    },
    create: {
      email: 'owner@whitecaves.ae',
      name: 'Ahmad Al-Rashid',
      role: 'owner',
      phone: '+971501234567',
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

  const totalUsers = agents.length + 4;
  console.log(
    `  ✅ ${totalUsers} users created (1 managing_director + 1 owner + 1 landlord + 1 tenant + ${agents.length} agents)`
  );

  return { managingDirector, owner, landlord, tenantUser, agents, totalUsers };
}
