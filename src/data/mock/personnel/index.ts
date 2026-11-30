/**
 * Personnel Directory — Barrel Index & Assembly (AEG-042 <350 lines)
 */

import type { PersonnelRole, PersonnelEntry } from './types.js';
import { MANAGERS_DATA } from './managers.data.js';
import { SUPERVISORS_PART1_DATA } from './supervisors1.data.js';
import { SUPERVISORS_PART2_DATA } from './supervisors2.data.js';
import { SUPERVISORS_PART3_DATA } from './supervisors3.data.js';

export * from './types.js';

export const PERSONNEL_DIRECTORY: PersonnelEntry[] = [
  ...MANAGERS_DATA,
  ...SUPERVISORS_PART1_DATA,
  ...SUPERVISORS_PART2_DATA,
  ...SUPERVISORS_PART3_DATA,
];

// --- Helpers ---
export const getPersonnelById = (id: string): PersonnelEntry | undefined =>
  PERSONNEL_DIRECTORY.find((p) => p.id === id);

export const getPersonnelByDepartment = (dept: string): PersonnelEntry[] =>
  PERSONNEL_DIRECTORY.filter((p) => p.department === dept);

export const getPersonnelByRole = (role: PersonnelRole): PersonnelEntry[] =>
  PERSONNEL_DIRECTORY.filter((p) => p.role === role);

export const getManagers = (): PersonnelEntry[] =>
  PERSONNEL_DIRECTORY.filter((p) => p.role === 'Manager');

export default PERSONNEL_DIRECTORY;
