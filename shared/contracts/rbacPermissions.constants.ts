/**
 * @file rbacPermissions.constants.ts
 * @description Single-source-of-truth RBAC roles, hierarchy weights, and permission scopes (AEG-047).
 */

export const RBAC_ROLES = {
  OWNER: 'owner',
  DIRECTOR: 'director',
  MANAGER: 'manager',
  ADMIN: 'admin',
  FINANCE: 'finance',
  TEAM_LEAD: 'team_lead',
  AGENT: 'agent',
  VIEWER: 'viewer',
  BUYER: 'buyer',
  TENANT: 'tenant',
} as const;

export type RbacRole = (typeof RBAC_ROLES)[keyof typeof RBAC_ROLES];

export const RBAC_ROLE_WEIGHTS: Record<RbacRole, number> = {
  owner: 100,
  director: 90,
  manager: 80,
  admin: 70,
  finance: 60,
  team_lead: 50,
  agent: 40,
  viewer: 20,
  buyer: 10,
  tenant: 10,
} as const;

export const RBAC_PERMISSIONS = {
  LEADS_READ: 'leads:read',
  LEADS_WRITE: 'leads:write',
  PROPERTIES_READ: 'properties:read',
  PROPERTIES_WRITE: 'properties:write',
  DEALS_READ: 'deals:read',
  DEALS_APPROVE: 'deals:approve',
  FINANCE_READ: 'finance:read',
  FINANCE_WRITE: 'finance:write',
  ADMIN_MANAGE: 'admin:manage',
} as const;

export type RbacPermission = (typeof RBAC_PERMISSIONS)[keyof typeof RBAC_PERMISSIONS];

export const ORGANOGRAM_TIERS = {
  LEVEL_0_ZOE: 'LEVEL_0_ZOE',
  LEVEL_1_DIRECTOR: 'LEVEL_1_DIRECTOR',
  LEVEL_2_MANAGER: 'LEVEL_2_MANAGER',
  LEVEL_3_AMGR: 'LEVEL_3_AMGR',
  LEVEL_4_SUPERVISOR: 'LEVEL_4_SUPERVISOR',
} as const;

export type OrganogramTier = (typeof ORGANOGRAM_TIERS)[keyof typeof ORGANOGRAM_TIERS];

export const ORGANOGRAM_SLOT_STATUS = {
  ACTIVE: 'ACTIVE',
  VACANT: 'VACANT',
} as const;

export type OrganogramSlotStatus =
  (typeof ORGANOGRAM_SLOT_STATUS)[keyof typeof ORGANOGRAM_SLOT_STATUS];
