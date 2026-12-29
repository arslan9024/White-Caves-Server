/**
 * jobRoleCatalog.fp.ts — Pure FP Job Role & Track Eligibility Formulas (AEG-042)
 */

import { JOB_ROLE_CATALOG, type JobRoleCatalogEntry } from './jobRoleCatalog.data.js';
import type { CandidateTrack } from './jobOffer.types.js';

export interface RoleFormulaResult<T> {
  readonly ok: boolean;
  readonly status: string;
  readonly data?: T;
  readonly error?: string;
}

export function getJobRolesByTrack(track: CandidateTrack): readonly JobRoleCatalogEntry[] {
  return JOB_ROLE_CATALOG.filter((role) => role.allowedTracks.includes(track));
}

export function getJobRolesByDepartment(departmentCode: string): readonly JobRoleCatalogEntry[] {
  return JOB_ROLE_CATALOG.filter(
    (role) => role.departmentCode === 'ALL' || role.departmentCode === departmentCode
  );
}

export function validateRoleTrackEligibility(
  roleCodeOrTitle: string,
  track: CandidateTrack
): RoleFormulaResult<JobRoleCatalogEntry> {
  const match = JOB_ROLE_CATALOG.find(
    (r) => r.code === roleCodeOrTitle || r.title === roleCodeOrTitle
  );
  if (!match) {
    return {
      ok: false,
      status: 'ROLE_NOT_FOUND',
      error: `Job role "${roleCodeOrTitle}" is not in the canonical catalog.`,
    };
  }
  if (!match.allowedTracks.includes(track)) {
    return {
      ok: false,
      status: 'TRACK_NOT_ALLOWED_FOR_ROLE',
      error: `Role "${match.title}" requires ${match.allowedTracks.join(' or ')} track (got ${track}).`,
    };
  }
  return {
    ok: true,
    status: 'ROLE_ELIGIBLE',
    data: match,
  };
}
