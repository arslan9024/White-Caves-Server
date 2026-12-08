import { describe, it, expect } from 'vitest';
import {
  ZOE_COO_JOB_RESPONSIBILITIES,
  DIRECTOR_JOB_RESPONSIBILITIES,
  MANAGER_JOB_RESPONSIBILITIES,
  ASSISTANT_MANAGER_JOB_RESPONSIBILITIES,
  getDirectorJobResponsibilities,
  getManagerJobResponsibilities,
  getAssistantManagerJobResponsibilities,
  SUPERVISOR_JOB_RESPONSIBILITIES,
  getSupervisorJobResponsibilities,
  getSupervisorsForAssistantManager,
} from './sanctumJobResponsibilities.js';

describe('sanctumJobResponsibilities', () => {
  it('defines AI Zoe (COO) executive mandate, cadences, KPIs, and escalation authority', () => {
    expect(ZOE_COO_JOB_RESPONSIBILITIES.mandate).toContain('Chief Operating Officer');
    expect(ZOE_COO_JOB_RESPONSIBILITIES.dailyCadence.length).toBeGreaterThanOrEqual(3);
    expect(ZOE_COO_JOB_RESPONSIBILITIES.weeklyCadence.length).toBeGreaterThanOrEqual(3);
    expect(ZOE_COO_JOB_RESPONSIBILITIES.kpis.length).toBeGreaterThanOrEqual(3);
    expect(ZOE_COO_JOB_RESPONSIBILITIES.escalationAuthority.length).toBeGreaterThanOrEqual(2);
  });

  it('defines all 12 Directors (DIR-01..DIR-12) with deliverables, SLAs, and DMS/TMS ownership', () => {
    const keys = Object.keys(DIRECTOR_JOB_RESPONSIBILITIES);
    expect(keys).toHaveLength(12);
    for (let i = 1; i <= 12; i++) {
      const code = `DIR-${String(i).padStart(2, '0')}`;
      const dept = `DEPT-${String(i).padStart(2, '0')}`;
      const entry = getDirectorJobResponsibilities(code);
      expect(entry).toBeDefined();
      expect(entry?.deptCode).toBe(dept);
      expect(entry?.coreDeliverables.length).toBeGreaterThanOrEqual(2);
      expect(entry?.slaTargets.length).toBeGreaterThanOrEqual(1);
      expect(entry?.dmsOwnership).toContain(dept);
      expect(entry?.tmsOwnership.length).toBeGreaterThan(0);
    }
  });

  it('defines all 108 Managers (MGR-01-1..MGR-12-9) with deliverables, SLAs, and DMS/TMS ownership', () => {
    const keys = Object.keys(MANAGER_JOB_RESPONSIBILITIES);
    expect(keys).toHaveLength(108);
    for (let d = 1; d <= 12; d++) {
      const dept = `DEPT-${String(d).padStart(2, '0')}`;
      const dir = `DIR-${String(d).padStart(2, '0')}`;
      for (let m = 1; m <= 9; m++) {
        const mgrCode = `MGR-${String(d).padStart(2, '0')}-${m}`;
        const entry = getManagerJobResponsibilities(mgrCode);
        expect(entry).toBeDefined();
        expect(entry?.deptCode).toBe(dept);
        expect(entry?.dirCode).toBe(dir);
        expect(entry?.coreDeliverables.length).toBeGreaterThanOrEqual(2);
        expect(entry?.slaTargets.length).toBeGreaterThanOrEqual(1);
        expect(entry?.dmsOwnership).toContain(mgrCode);
        expect(entry?.tmsOwnership.length).toBeGreaterThan(0);
      }
    }
  });

  it('defines all 1,296 Assistant Managers (AMGR-01-1-01..AMGR-12-9-12) with deliverables, SLAs, and DMS/TMS ownership', () => {
    const keys = Object.keys(ASSISTANT_MANAGER_JOB_RESPONSIBILITIES);
    expect(keys).toHaveLength(1296);

    const sampleAmina = getAssistantManagerJobResponsibilities('AMGR-05-2-01');
    expect(sampleAmina).toBeDefined();
    expect(sampleAmina?.assistantManagerName).toBe('AI Amina Leasing');
    expect(sampleAmina?.mgrCode).toBe('MGR-05-2');
    expect(sampleAmina?.deptCode).toBe('DEPT-05');
    expect(sampleAmina?.dirCode).toBe('DIR-05');
    expect(sampleAmina?.coreDeliverables.length).toBeGreaterThanOrEqual(3);
    expect(sampleAmina?.slaTargets.length).toBeGreaterThanOrEqual(2);
    expect(sampleAmina?.dmsOwnership).toContain('AMGR-05-2-01');

    const sampleLast = getAssistantManagerJobResponsibilities('AMGR-12-9-12');
    expect(sampleLast).toBeDefined();
    expect(sampleLast?.mgrCode).toBe('MGR-12-9');
    expect(sampleLast?.deptCode).toBe('DEPT-12');
    expect(sampleLast?.dirCode).toBe('DIR-12');
  });

  it('defines explicit responsibilities for all 11,664 Supervisors (SUP-01-1-01-1..SUP-12-9-12-9)', () => {
    expect(Object.keys(SUPERVISOR_JOB_RESPONSIBILITIES)).toHaveLength(11664);

    const namedExpectations: Array<[string, string]> = [
      ['SUP-02-6-01-1', 'AI Diana'],
      ['SUP-05-2-01-1', 'AI Daisy'],
      ['SUP-06-1-01-1', 'AI Mary'],
      ['SUP-08-1-01-1', 'AI Linda'],
      ['SUP-11-1-01-1', 'AI Henry'],
      ['SUP-12-1-01-1', 'AI Mary Wilkes'],
    ];

    for (const [code, expectedName] of namedExpectations) {
      const sup = getSupervisorJobResponsibilities(code);
      expect(sup).toBeDefined();
      expect(sup?.supervisorName).toBe(expectedName);
      expect(sup?.coreDeliverables.length).toBeGreaterThanOrEqual(3);
      expect(sup?.slaTargets.length).toBeGreaterThanOrEqual(2);
      expect(sup?.dmsOwnership).toContain(code);
    }

    const lastSup = getSupervisorJobResponsibilities('SUP-12-9-12-9');
    expect(lastSup).toBeDefined();
    expect(lastSup?.amgrCode).toBe('AMGR-12-9-12');
    expect(lastSup?.mgrCode).toBe('MGR-12-9');
    expect(lastSup?.deptCode).toBe('DEPT-12');
    expect(lastSup?.dirCode).toBe('DIR-12');

    expect(getSupervisorsForAssistantManager('DEPT-05', 2, 1)).toHaveLength(9);
  });
});
