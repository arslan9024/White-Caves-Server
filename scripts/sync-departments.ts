import dotenv from 'dotenv';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';
import { LOCKED_DEPARTMENTS_12 } from '../server/services/org/orgHierarchy.fp.js';

dotenv.config({ path: path.resolve(process.cwd(), '../secrets/.env') });
dotenv.config();

const prisma = new PrismaClient();

async function main(): Promise<void> {
  const org = await prisma.organization.findFirst();
  if (!org) {
    throw new Error('No Organization record found in MongoDB. Run prisma db seed first.');
  }

  const canonicalBySlot = new Map(LOCKED_DEPARTMENTS_12.map((d) => [d.slot, d]));
  const canonicalCodes = new Set(LOCKED_DEPARTMENTS_12.map((d) => d.code));

  for (const dept of LOCKED_DEPARTMENTS_12) {
    await prisma.department.upsert({
      where: { slot: dept.slot },
      update: {
        code: dept.code,
        name: dept.name,
        nameAr: dept.nameAr,
        description: dept.description,
        isLocked: true,
        isActive: true,
      },
      create: {
        organizationId: org.id,
        slot: dept.slot,
        code: dept.code,
        name: dept.name,
        nameAr: dept.nameAr,
        description: dept.description,
        isLocked: true,
        isActive: true,
      },
    });
  }

  const allDepts = await prisma.department.findMany({ orderBy: { slot: 'asc' } });
  const staleDepts = allDepts.filter((d) => !canonicalCodes.has(d.code) || d.slot < 1 || d.slot > 12);

  for (const stale of staleDepts) {
    const targetDef = canonicalBySlot.get(stale.slot) ?? canonicalBySlot.get(4);
    const target = targetDef
      ? await prisma.department.findUnique({ where: { code: targetDef.code } })
      : null;

    if (target && target.id !== stale.id) {
      await prisma.subDepartment.updateMany({ where: { departmentId: stale.id }, data: { departmentId: target.id } });
      await prisma.director.updateMany({ where: { departmentId: stale.id }, data: { departmentId: target.id } });
      await prisma.orgMember.updateMany({ where: { departmentId: stale.id }, data: { departmentId: target.id } });
    }
    await prisma.department.delete({ where: { id: stale.id } });
  }

  const finalDepts = await prisma.department.findMany({ orderBy: { slot: 'asc' } });
  const dept04 = finalDepts.find((d) => d.code === 'DEPT-04');
  const dept10 = finalDepts.find((d) => d.code === 'DEPT-10');

  console.log(`Synced Departments: ${finalDepts.length}/12 (removed ${staleDepts.length} stale)`);
  console.log(`DEPT-04 (slot ${dept04?.slot}): ${dept04?.name}`);
  console.log(`DEPT-10 (slot ${dept10?.slot}): ${dept10?.name}`);
}

main()
  .catch((err) => {
    console.error('sync-departments failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
