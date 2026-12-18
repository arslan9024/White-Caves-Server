// FILE: server/services/auth/profileMapper.fp.ts
/**
 * Pure FP Profile Mappers
 * Single Purpose: Transform raw user + count records into sanitized profile DTOs.
 */

import { resolveProfileCompletion } from '../../controllers/auth/authCommon.js';
import { isRoleConfirmed } from '../../controllers/auth/selfServiceRolePolicy.js';
import { resolveUserRolesPayload } from '../../utils/ssoRolesAndRedirect.fp.js';

export interface ProfileCounts {
  leadsAssigned: number;
  commissions: number;
  properties: number;
}

export interface RawProfileUser {
  id: string;
  email: string;
  name: string | null;
  role: string;
  phone: string | null;
  department: string | null;
  photoUrl: string | null;
  status: string;
  createdAt: Date;
  passwordHash?: string | null;
  twoFactorEnabled?: boolean;
  totpEnabled?: boolean;
}

export const maskSensitivePhone = (phone: string | null | undefined): string | null => {
  if (!phone) return null;
  const trimmed = phone.trim();
  if (trimmed.length <= 4) return '****';
  return `${'*'.repeat(Math.max(0, trimmed.length - 4))}${trimmed.slice(-4)}`;
};

export const buildProfileResponsePayload = (
  user: RawProfileUser,
  counts: ProfileCounts
) => {
  const { passwordHash, ...safeUser } = user;

  return {
    ...safeUser,
    _count: counts,
    ...resolveUserRolesPayload(user.role),
    isRoleConfirmed: isRoleConfirmed(user.role),
    hasPassword: Boolean(passwordHash),
    ...resolveProfileCompletion(user),
    twoFactorEnabled: Boolean(user.twoFactorEnabled ?? user.totpEnabled),
  };
};
