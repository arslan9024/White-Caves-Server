/**
 * @file rbacPermissions.fp.ts
 * @description Pure functional RBAC hierarchy & role-comparison helpers (AEG-046, AEG-047).
 */

import {
  RBAC_ROLE_WEIGHTS,
  RBAC_ROLES,
  type RbacRole,
} from './rbacPermissions.constants.js';

const ALL_ROLES = new Set<string>(Object.values(RBAC_ROLES));

export function isValidRbacRole(value: string): value is RbacRole {
  return ALL_ROLES.has(value);
}

export function getRbacRoleWeight(role: RbacRole): number {
  return RBAC_ROLE_WEIGHTS[role] ?? 0;
}

export function hasMinimumRbacRole(
  actorRole: RbacRole,
  requiredRole: RbacRole,
): boolean {
  return getRbacRoleWeight(actorRole) >= getRbacRoleWeight(requiredRole);
}
