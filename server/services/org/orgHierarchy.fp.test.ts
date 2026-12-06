import { describe, it, expect } from 'vitest';
import {
  LOCKED_DEPARTMENTS_12,
  validateOrgNode,
  validateReportingLink,
  validateSingleManagingDirector,
  type OrgNodeInput,
} from './orgHierarchy.fp.js';

describe('orgHierarchy.fp (Levels 0-4 & 12 Locked Departments)', () => {
  it('defines exactly 12 locked departments', () => {
    expect(LOCKED_DEPARTMENTS_12).toHaveLength(12);
    expect(LOCKED_DEPARTMENTS_12.every((d) => d.isLocked)).toBe(true);
    expect(LOCKED_DEPARTMENTS_12[0].code).toBe('DEPT-01');
    expect(LOCKED_DEPARTMENTS_12[11].code).toBe('DEPT-12');
  });

  const md: OrgNodeInput = {
    id: 'md-1',
    code: 'MD-01',
    role: 'MANAGING_DIRECTOR',
    level: 0,
    departmentId: null,
    managerId: null,
  };

  const dir: OrgNodeInput = {
    id: 'dir-1',
    code: 'DIR-01',
    role: 'DEPARTMENT_DIRECTOR',
    level: 1,
    departmentId: 'dept-1',
    managerId: 'md-1',
  };

  const mgr: OrgNodeInput = {
    id: 'mgr-1',
    code: 'MGR-01-1',
    role: 'MANAGER',
    level: 2,
    departmentId: 'dept-1',
    managerId: 'dir-1',
  };

  const amgr: OrgNodeInput = {
    id: 'amgr-1',
    code: 'AMGR-01-1-01',
    role: 'ASSISTANT_MANAGER',
    level: 3,
    departmentId: 'dept-1',
    managerId: 'mgr-1',
  };

  const sup: OrgNodeInput = {
    id: 'sup-1',
    code: 'SUP-01-1-01-1',
    role: 'SUPERVISOR',
    level: 4,
    departmentId: 'dept-1',
    managerId: 'amgr-1',
  };

  it('validates clean 0 -> 1 -> 2 -> 3 -> 4 chain', () => {
    expect(validateReportingLink(md, null).valid).toBe(true);
    expect(validateReportingLink(dir, md).valid).toBe(true);
    expect(validateReportingLink(mgr, dir).valid).toBe(true);
    expect(validateReportingLink(amgr, mgr).valid).toBe(true);
    expect(validateReportingLink(sup, amgr).valid).toBe(true);
  });

  it('rejects level gap (Supervisor reporting directly to Director)', () => {
    const res = validateReportingLink(sup, dir);
    expect(res.valid).toBe(false);
    expect(res.reason).toContain('Level gap violation');
  });

  it('rejects cross-department reporting for Levels 2-4', () => {
    const otherDeptMgr: OrgNodeInput = { ...mgr, departmentId: 'dept-2' };
    const res = validateReportingLink(otherDeptMgr, dir);
    expect(res.valid).toBe(false);
    expect(res.reason).toContain('Cross-department reporting violation');
  });

  it('enforces single Level 0 Managing Director', () => {
    expect(validateSingleManagingDirector([md, dir]).valid).toBe(true);
    expect(validateSingleManagingDirector([md, { ...md, id: 'md-2' }]).valid).toBe(false);
  });
});
