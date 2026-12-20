/**
 * sovereignMasterGate.fp.ts — Fail-closed protection gate preventing destructive cleanup,
 * quarantine, or teardown of SOVEREIGN_MASTER, locked FleetSimPolicy, or protected SIM targets.
 * AEG-042 (<350 lines, pure FP) | AEG-043-P (masked IDs only)
 */

export const PROTECTED_FLEET_SUFFIXES: ReadonlySet<string> = new Set(['0056', '6136']);
export const PROTECTED_ROLE_TIERS: ReadonlySet<string> = new Set(['SOVEREIGN_MASTER']);
export const SESSION_DIR_PREFIX = 'session-';
const SUFFIX_LEN = 4;

export interface ProtectedPolicySnapshot {
  simId: string;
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

const hasProtectedSuffix = (value?: string | null): boolean => {
  if (!value) return false;
  const digits = value.replace(/\D/g, '');
  if (digits.length < SUFFIX_LEN) return false;
  return PROTECTED_FLEET_SUFFIXES.has(digits.slice(-SUFFIX_LEN));
};

export const isPolicyProtected = (policy: ProtectedPolicySnapshot): boolean =>
  policy.isLocked ||
  PROTECTED_ROLE_TIERS.has(policy.roleTier) ||
  hasProtectedSuffix(policy.maskedMsisdn);

export const buildProtectedTargetSet = (
  policies: readonly ProtectedPolicySnapshot[],
): ReadonlySet<string> => {
  const protectedIds = new Set<string>();
  for (const policy of policies) {
    if (!isPolicyProtected(policy)) continue;
    for (const raw of [policy.simId, policy.sessionId, policy.maskedMsisdn]) {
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
): GateCheckResult => {
  if (hasProtectedSuffix(targetId)) {
    return { protected: true, reason: 'PROTECTED_MSISDN_SUFFIX' };
  }
  const protectedIds = buildProtectedTargetSet(policies);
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
