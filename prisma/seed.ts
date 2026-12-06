/**
 * White Caves CRM — Database Seed Script
 * Populates MongoDB with realistic UAE real estate data
 *
 * Usage: npx ts-node prisma/seed.ts
 *    or: npx tsx prisma/seed.ts
 */
/* eslint-disable no-console, @typescript-eslint/no-explicit-any */

import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

// Default password for all seeded users (dev only — override via SEED_PASSWORD env var)
const DEFAULT_PASSWORD = process.env.SEED_PASSWORD || 'password123';
const hashPassword = async (pw: string) => bcrypt.hash(pw, 12);

async function main() {
  console.log('🌱 Seeding White Caves CRM database...\n');

  // ─── 0. CLEANUP ────────────────────────────────────────────────────────
  // Use raw MongoDB drop to handle corrupt data (non-ObjectID IDs from earlier schema)
  console.log('🧹 Cleaning existing data (raw drop)...');
  const collections = [
    'Activity',
    'Commission',
    'Transaction',
    'Tenant',
    'Lead',
    'Property',
    'User',
  ];
  for (const col of collections) {
    try {
      await prisma.$runCommandRaw({ drop: col });
      console.log(`  ✅ Dropped collection: ${col}`);
    } catch (e: any) {
      // Collection might not exist — that's fine
      console.log(
        `  ℹ️  Collection ${col}: ${e.message?.includes('ns not found') ? 'does not exist' : e.message || 'skipped'}`
      );
    }
  }
  console.log('  ✅ All collections cleaned\n');

  // ─── MODULAR SEED STEPS ─────────────────────────────────────────────────
  const { seedOrgHierarchy } = await import('./seed_chunks/seedOrgHierarchy.js');
  await seedOrgHierarchy(prisma);

  const { seedUsers } = await import('./seed_chunks/seedUsers.js');
  const { seedProperties } = await import('./seed_chunks/seedProperties.js');
  const { seedLeads } = await import('./seed_chunks/seedLeads.js');
  const { seedDealsAndActivities } = await import('./seed_chunks/seedDealsAndActivities.js');

  const { managingDirector, agents, totalUsers } = await seedUsers(prisma, hashPassword);
  const properties = await seedProperties(prisma);
  const leads = await seedLeads(prisma, agents, managingDirector);
  const { commissions, transactions, tenants, activities } = await seedDealsAndActivities(prisma, agents, properties, leads, managingDirector);

  // ─── SUMMARY ───────────────────────────────────────────────────────────
  console.log(`
╔════════════════════════════════════════════════════════════╗
║  🌱 DATABASE SEEDED SUCCESSFULLY                         ║
╠════════════════════════════════════════════════════════════╣
║  Users:        ${totalUsers} (1 managing_director + 1 landlord + 1 tenant + ${agents.length} agents) ║
║  Properties:   ${properties.length}                                       ║
║  Leads:        ${leads.length}                                       ║
║  Commissions:  ${commissions.length}                                        ║
║  Transactions: ${transactions.length}                                        ║
║  Tenants:      ${tenants.length}                                        ║
║  Activities:   ${activities.length}                                       ║
╠════════════════════════════════════════════════════════════╣
║  Total Records: ${totalUsers + properties.length + leads.length + commissions.length + transactions.length + tenants.length + activities.length}                                     ║
╚════════════════════════════════════════════════════════════╝
  `);
}

main()
  .then(async () => {
    await prisma.$disconnect();
    console.log('✅ Done! Prisma disconnected.\n');
  })
  .catch(async e => {
    console.error('❌ Seed failed:', e);
    await prisma.$disconnect();
    process.exit(1);
  });

