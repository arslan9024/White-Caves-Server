/**
 * fleetSimCrud.fp.ts — Pure FP helpers for WhatsApp Fleet SIM CRUD, E.164 validation,
 * duplicate detection, pacing profile rules, and primary master guard.
 * AEG-042 (<350 lines) | AEG-046 (Hybrid OOP/FP)
 */

import type { PoolAccountConfig } from '../lindaPoolAccountsConfig.js';
import type { SimTier } from '../leasingSimOutreachFormula.js';

export type FleetSimRole = 'master' | 'servant' | 'hunter' | 'probation';

export type FleetPacingProfile =
  | 'PRIMARY_MASTER_CLOSER'
  | 'HUNTER_OUTREACH'
  | 'PROBATION_2X_STRICT'
  | 'STANDARD';

export interface FleetSimInput {
  phoneNumber: string;
  label?: string;
  role?: FleetSimRole;
  pacingProfile?: FleetPacingProfile;
}

export interface FleetSimUpdateInput {
  phoneNumber?: string;
  label?: string;
  role?: FleetSimRole;
  pacingProfile?: FleetPacingProfile;
  confirmPrimaryMasterChange?: boolean;
}

export interface E164ValidationResult {
  valid: boolean;
  e164: string;
  digits: string;
  error?: string;
}

const VALID_ROLES = new Set<FleetSimRole>(['master', 'servant', 'hunter', 'probation']);
const VALID_PACING = new Set<FleetPacingProfile>([
  'PRIMARY_MASTER_CLOSER',
  'HUNTER_OUTREACH',
  'PROBATION_2X_STRICT',
  'STANDARD',
]);

/**
 * Normalizes and validates an international E.164 phone number.
 * Strips spaces, dashes, parentheses, and dots; enforces leading `+` and 8-15 digits.
 * Validates UAE `+9715XXXXXXXX` formats cleanly.
 */
export function normalizeAndValidateE164(raw: string): E164ValidationResult {
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/[\s\-().]/g, '');

  if (!cleaned) {
    return { valid: false, e164: '', digits: '', error: 'Phone number is required' };
  }

  const withPlus = cleaned.startsWith('00')
    ? `+${cleaned.slice(2)}`
    : cleaned.startsWith('+')
      ? cleaned
      : `+${cleaned}`;

  if (!/^\+[1-9]\d{7,14}$/.test(withPlus)) {
    return {
      valid: false,
      e164: withPlus,
      digits: withPlus.replace(/\D/g, ''),
      error: 'Invalid E.164 phone number. Expected + followed by 8 to 15 digits (e.g. +971501234567).',
    };
  }

  const digits = withPlus.slice(1);
  if (digits.startsWith('971') && !/^9715\d{8}$/.test(digits) && digits.length !== 12) {
    return {
      valid: false,
      e164: withPlus,
      digits,
      error: 'Invalid UAE mobile E.164 format. Expected +9715XXXXXXXX (12 digits).',
    };
  }

  return { valid: true, e164: withPlus, digits };
}

/**
 * Checks whether a normalized E.164 phone number already exists in the fleet
 * (excluding `excludeSimId` when updating an existing SIM).
 */
export function findDuplicateFleetSim(
  accounts: PoolAccountConfig[],
  digits: string,
  excludeSimId?: string
): PoolAccountConfig | undefined {
  return accounts.find((acc) => {
    if (excludeSimId && acc.id === excludeSimId) return false;
    const accDigits = String(acc.phoneNumber || '').replace(/\D/g, '');
    return accDigits === digits;
  });
}

export function resolvePoolRole(role?: string): PoolAccountConfig['role'] {
  if (role === 'master') return 'master';
  if (role === 'servant' || role === 'hunter' || role === 'probation') return 'servant';
  return 'servant';
}

export function resolveSimTier(
  role?: FleetSimRole,
  pacingProfile?: FleetPacingProfile
): SimTier {
  if (pacingProfile === 'PRIMARY_MASTER_CLOSER' || role === 'master') {
    return 'PRIMARY_MASTER_CLOSER';
  }
  return 'HUNTER_OUTREACH';
}

export function resolveHourlyLimit(
  role?: FleetSimRole,
  pacingProfile?: FleetPacingProfile
): number {
  if (pacingProfile === 'PROBATION_2X_STRICT' || role === 'probation') return 2;
  if (pacingProfile === 'PRIMARY_MASTER_CLOSER' || role === 'master') return 25;
  return 18;
}

export function isValidFleetRole(role: unknown): role is FleetSimRole {
  return typeof role === 'string' && VALID_ROLES.has(role as FleetSimRole);
}

export function isValidPacingProfile(profile: unknown): profile is FleetPacingProfile {
  return typeof profile === 'string' && VALID_PACING.has(profile as FleetPacingProfile);
}

export function generateNextSimId(accounts: PoolAccountConfig[], role: FleetSimRole): string {
  const nextNum = accounts.length + 1;
  const padded = String(nextNum).padStart(2, '0');
  const suffix = role === 'master' ? 'master' : role === 'probation' ? 'probation' : 'hunter';
  let candidate = `sim-${padded}-${suffix}`;
  const existingIds = new Set(accounts.map((a) => a.id));
  let counter = nextNum;
  while (existingIds.has(candidate)) {
    counter += 1;
    candidate = `sim-${String(counter).padStart(2, '0')}-${suffix}`;
  }
  return candidate;
}
