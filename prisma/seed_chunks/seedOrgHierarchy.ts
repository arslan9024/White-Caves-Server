/**
 * Idempotent Seed for 12 Locked Departments & Levels 0-4 Org Hierarchy
 * AEGIS V6.0 (AEG-042 < 350 lines)
 */
import type { PrismaClient } from '@prisma/client';
import { LOCKED_DEPARTMENTS_12 } from '../../server/services/org/orgHierarchy.fp.js';

export async function seedOrgHierarchy(prisma: PrismaClient) {
  const org = await prisma.organization.upsert({
    where: { tradeLicenseNumber: 'CN-1094821' },
    update: { isActive: true },
    create: {
      companyName: 'White Caves Real Estate LLC',
      legalName: 'White Caves Real Estate L.L.C',
      jurisdiction: 'Dubai, UAE',
      tradeLicenseNumber: 'CN-1094821',
      ornNumber: 'ORN-28491',
      taxRegistrationNumber: 'TRN-100458920100003',
    },
  });

  const md = await prisma.orgMember.upsert({
    where: { code: 'MD-01' },
    update: {
      role: 'MANAGING_DIRECTOR',
      level: 0,
      departmentId: null,
      managerId: null,
      description: 'Level 0 Sovereign Managing Director overseeing all 12 locked departments.',
      isActive: true,
    },
    create: {
      code: 'MD-01',
      name: 'Arslan Malik',
      description: 'Level 0 Sovereign Managing Director overseeing all 12 locked departments.',
      role: 'MANAGING_DIRECTOR',
      level: 0,
      departmentId: null,
      managerId: null,
      isAi: false,
      isActive: true,
    },
  });

  for (const dept of LOCKED_DEPARTMENTS_12) {
    const dbDept = await prisma.department.upsert({
      where: { code: dept.code },
      update: {
        name: dept.name,
        nameAr: dept.nameAr,
        description: dept.description,
        slot: dept.slot,
        isLocked: true,
        isActive: true,
      },
      create: {
        organizationId: org.id,
        code: dept.code,
        name: dept.name,
        nameAr: dept.nameAr,
        description: dept.description,
        slot: dept.slot,
        isLocked: true,
        isActive: true,
      },
    });

    const floor = await prisma.floor.upsert({
      where: { floorNumber: dept.slot },
      update: {
        organizationId: org.id,
        name: `Floor ${dept.slot} — ${dept.name}`,
        nameAr: dept.nameAr,
        description: dept.description,
        isExecutive: false,
        departmentId: dbDept.id,
      },
      create: {
        organizationId: org.id,
        floorNumber: dept.slot,
        name: `Floor ${dept.slot} — ${dept.name}`,
        nameAr: dept.nameAr,
        description: dept.description,
        isExecutive: false,
        departmentId: dbDept.id,
      },
    });

    const dirCode = `DIR-${String(dept.slot).padStart(2, '0')}`;
    const dir = await prisma.orgMember.upsert({
      where: { code: dirCode },
      update: { role: 'DEPARTMENT_DIRECTOR', level: 1, departmentId: dbDept.id, managerId: md.id, description: `Level 1 Department Director leading ${dept.name} on Floor ${dept.slot}.`, isActive: true },
      create: {
        code: dirCode,
        name: `${dept.name} Director`,
        description: `Level 1 Department Director leading ${dept.name} on Floor ${dept.slot}.`,
        role: 'DEPARTMENT_DIRECTOR',
        level: 1,
        departmentId: dbDept.id,
        managerId: md.id,
        isAi: true,
        isActive: true,
      },
    });

    const mgrCode = `MGR-${String(dept.slot).padStart(2, '0')}-1`;
    const mgr = await prisma.orgMember.upsert({
      where: { code: mgrCode },
      update: { role: 'MANAGER', level: 2, departmentId: dbDept.id, managerId: dir.id, description: `Level 2 Manager overseeing ${dept.name} operations (Division Suite).`, isActive: true },
      create: {
        code: mgrCode,
        name: `${dept.name} Manager`,
        description: `Level 2 Manager overseeing ${dept.name} operations (Division Suite).`,
        role: 'MANAGER',
        level: 2,
        departmentId: dbDept.id,
        managerId: dir.id,
        isAi: true,
        isActive: true,
      },
    });

    const amgrCode = `AMGR-${String(dept.slot).padStart(2, '0')}-1-01`;
    const amgr = await prisma.orgMember.upsert({
      where: { code: amgrCode },
      update: { role: 'ASSISTANT_MANAGER', level: 3, departmentId: dbDept.id, managerId: mgr.id, description: `Level 3 Assistant Manager coordinating ${dept.name} sub-team & shifts (Unit Pod).`, isActive: true },
      create: {
        code: amgrCode,
        name: `${dept.name} Assistant Manager`,
        description: `Level 3 Assistant Manager coordinating ${dept.name} sub-team & shifts (Unit Pod).`,
        role: 'ASSISTANT_MANAGER',
        level: 3,
        departmentId: dbDept.id,
        managerId: mgr.id,
        isAi: true,
        isActive: true,
      },
    });

    const supCode = `SUP-${String(dept.slot).padStart(2, '0')}-1-01-1`;
    const sup = await prisma.orgMember.upsert({
      where: { code: supCode },
      update: { role: 'SUPERVISOR', level: 4, departmentId: dbDept.id, managerId: amgr.id, description: `Level 4 Supervisor leading frontline execution in ${dept.name} (Operations Cell).`, isActive: true },
      create: {
        code: supCode,
        name: `${dept.name} Supervisor`,
        description: `Level 4 Supervisor leading frontline execution in ${dept.name} (Operations Cell).`,
        role: 'SUPERVISOR',
        level: 4,
        departmentId: dbDept.id,
        managerId: amgr.id,
        isAi: true,
        isActive: true,
      },
    });

    await prisma.office.upsert({
      where: { code: `DIV-${String(dept.slot).padStart(2, '0')}-1` },
      update: { floorId: floor.id, orgMemberId: mgr.id, officeKind: 'DIVISION_SUITE', name: `${dept.name} Division Suite 1`, isActive: true },
      create: { floorId: floor.id, orgMemberId: mgr.id, officeKind: 'DIVISION_SUITE', code: `DIV-${String(dept.slot).padStart(2, '0')}-1`, name: `${dept.name} Division Suite 1`, description: 'Manager office suite (Level 2).' },
    });
    await prisma.office.upsert({
      where: { code: `UNIT-${String(dept.slot).padStart(2, '0')}-1-01` },
      update: { floorId: floor.id, orgMemberId: amgr.id, officeKind: 'UNIT_POD', name: `${dept.name} Unit Pod 01`, isActive: true },
      create: { floorId: floor.id, orgMemberId: amgr.id, officeKind: 'UNIT_POD', code: `UNIT-${String(dept.slot).padStart(2, '0')}-1-01`, name: `${dept.name} Unit Pod 01`, description: 'Assistant Manager unit pod (Level 3).' },
    });
    await prisma.office.upsert({
      where: { code: `CELL-${String(dept.slot).padStart(2, '0')}-1-01-1` },
      update: { floorId: floor.id, orgMemberId: sup.id, officeKind: 'OPERATIONS_CELL', name: `${dept.name} Operations Cell 1`, isActive: true },
      create: { floorId: floor.id, orgMemberId: sup.id, officeKind: 'OPERATIONS_CELL', code: `CELL-${String(dept.slot).padStart(2, '0')}-1-01-1`, name: `${dept.name} Operations Cell 1`, description: 'Supervisor operations cell (Level 4).' },
    });
  }

  const floor13 = await prisma.floor.upsert({
    where: { floorNumber: 13 },
    update: {
      organizationId: org.id,
      name: 'Floor 13 — Managing Director Penthouse',
      nameAr: 'الطابق 13 — جناح المدير العام',
      description: 'Executive penthouse floor for Level 0 Managing Director (MD-01).',
      isExecutive: true,
      departmentId: null,
    },
    create: {
      organizationId: org.id,
      floorNumber: 13,
      name: 'Floor 13 — Managing Director Penthouse',
      nameAr: 'الطابق 13 — جناح المدير العام',
      description: 'Executive penthouse floor for Level 0 Managing Director (MD-01).',
      isExecutive: true,
      departmentId: null,
    },
  });

  await prisma.office.upsert({
    where: { code: 'EXEC-13' },
    update: { floorId: floor13.id, orgMemberId: md.id, officeKind: 'EXECUTIVE_SUITE', name: 'Arslan Malik — Executive Suite', isActive: true },
    create: { floorId: floor13.id, orgMemberId: md.id, officeKind: 'EXECUTIVE_SUITE', code: 'EXEC-13', name: 'Arslan Malik — Executive Suite', description: 'Managing Director (MD-01) office on Floor 13.' },
  });

  return { organizationId: org.id, mdId: md.id, departmentsCount: LOCKED_DEPARTMENTS_12.length, floorsCount: 13 };
}
