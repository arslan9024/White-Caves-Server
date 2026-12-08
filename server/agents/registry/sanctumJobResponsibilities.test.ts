import { describe, it, expect } from 'vitest';
import {
  ZOE_COO_JOB_RESPONSIBILITIES,
  DIRECTOR_JOB_RESPONSIBILITIES,
  getDirectorJobResponsibilities,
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
});
