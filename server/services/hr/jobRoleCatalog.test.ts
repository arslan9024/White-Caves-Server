import { describe, expect, it } from 'vitest';
import { JOB_ROLE_CATALOG } from './jobRoleCatalog.data.js';
import {
  getJobRolesByDepartment,
  getJobRolesByTrack,
  validateRoleTrackEligibility,
} from './jobRoleCatalog.fp.js';

describe('jobRoleCatalog.fp', () => {
  it('contains all 6 hierarchy levels', () => {
    const levels = new Set(JOB_ROLE_CATALOG.map((r) => r.level));
    expect(levels.size).toBe(6);
  });

  it('blocks FRESHER candidates from DIRECTOR / MANAGER leadership roles', () => {
    const dirCheck = validateRoleTrackEligibility('DIR-DEPT', 'FRESHER');
    expect(dirCheck.ok).toBe(false);
    expect(dirCheck.status).toBe('TRACK_NOT_ALLOWED_FOR_ROLE');

    const expCheck = validateRoleTrackEligibility('DIR-DEPT', 'EXPERIENCED');
    expect(expCheck.ok).toBe(true);
  });

  it('filters roles by track and department', () => {
    const fresherRoles = getJobRolesByTrack('FRESHER');
    expect(fresherRoles.every((r) => r.allowedTracks.includes('FRESHER'))).toBe(true);

    const dept05Roles = getJobRolesByDepartment('DEPT-05');
    expect(dept05Roles.some((r) => r.code === 'AGT-SALES-LEASING')).toBe(true);
  });
});
