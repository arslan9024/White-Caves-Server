/**
 * sovereignMasterGate.fp.ts — Fail-closed protection gate preventing destructive cleanup,
 * quarantine, or teardown of SOVEREIGN_MASTER, locked FleetSimPolicy, or protected SIM targets.
 * AEG-042 (<350 lines, pure FP) | AEG-043-P (masked IDs only)
 */

import { SOVEREIGN_MASTER_DIGITS } from './fleet/fleetRoles.constants.js';

const SUFFIX_LEN = 4;
const MASTER_SUFFIX = SOVEREIGN_MASTER_DIGITS.slice(-SUFFIX_LEN);

export const PROTECTED_FLEET_SUFFIXES: ReadonlySet<string> = new Set([MASTER_SUFFIX]);
export const PROTECTED_ROLE_TIERS: ReadonlySet<string> = new Set(['SOVEREIGN_MASTER']);
export const SESSION_DIR_PREFIX = 'session-';

export interface ProtectedPolicySnapshot {
  phoneDigits: string;
  sessionId: string;
  maskedMsisdn: string;
  roleTier: string;
  isLocked: boolean;
}

export interface GateCheckResult {
  protected: boolean;
  reason?: string;
}

const normalizeId = (value: string): string => value.trim().toLowerCase();

const stripSessionPrefix = (value: string): string => {
  const norm = normalizeId(value);
  return norm.startsWith(SESSION_DIR_PREFIX) ? norm.slice(SESSION_DIR_PREFIX.length) : norm;
};

const hasProtectedSuffix = (
  value?: string | null,
  protectedSuffixes: ReadonlySet<string> = PROTECTED_FLEET_SUFFIXES,
): boolean => {
  if (!value) return false;
  const digits = value.replace(/\D/g, '');
  return digits.length >= SUFFIX_LEN && protectedSuffixes.has(digits.slice(-SUFFIX_LEN));
};

export const isPolicyProtected = (
  policy: ProtectedPolicySnapshot,
  protectedSuffixes: ReadonlySet<string> = PROTECTED_FLEET_SUFFIXES,
): boolean =>
  policy.isLocked ||
  PROTECTED_ROLE_TIERS.has(policy.roleTier) ||
  hasProtectedSuffix(policy.maskedMsisdn, protectedSuffixes);

export const buildProtectedTargetSet = (
  policies: readonly ProtectedPolicySnapshot[],
  protectedSuffixes: ReadonlySet<string> = PROTECTED_FLEET_SUFFIXES,
): ReadonlySet<string> => {
  const protectedIds = new Set<string>();
  for (const policy of policies) {
    if (!isPolicyProtected(policy, protectedSuffixes)) continue;
    for (const raw of [policy.phoneDigits, policy.sessionId, policy.maskedMsisdn]) {
      if (!raw) continue;
      protectedIds.add(normalizeId(raw));
      protectedIds.add(stripSessionPrefix(raw));
    }
  }
  return protectedIds;
};

export const checkProtectedFleetTarget = (
  targetId: string,
  policies: readonly ProtectedPolicySnapshot[],
  protectedSuffixes: ReadonlySet<string> = PROTECTED_FLEET_SUFFIXES,
): GateCheckResult => {
  if (hasProtectedSuffix(targetId, protectedSuffixes)) {
    return { protected: true, reason: 'PROTECTED_MSISDN_SUFFIX' };
  }
  const protectedIds = buildProtectedTargetSet(policies, protectedSuffixes);
  const norm = normalizeId(targetId);
  const stripped = stripSessionPrefix(targetId);
  if (protectedIds.has(norm) || protectedIds.has(stripped)) {
    return { protected: true, reason: 'PROTECTED_FLEET_SIM_POLICY' };
  }
  return { protected: false };
};

export const assertNotProtectedFleetTarget = (
  targetId: string,
  policies: readonly ProtectedPolicySnapshot[],
  operation: string,
): void => {
  const result = checkProtectedFleetTarget(targetId, policies);
  if (result.protected) {
    throw new Error(
      `[SOVEREIGN-MASTER-GATE] Blocked "${operation}" on protected target "${targetId}" (${result.reason}).`,
    );
  }
};
