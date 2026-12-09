import type { SanctumTierType } from './sanctumTreeMath.fp.js';

export const TIER_ORDER: readonly SanctumTierType[] = [
  'ZOE',
  'DIRECTOR',
  'MANAGER',
  'AMGR',
  'SUPERVISOR',
] as const;

export interface DelegationValidationResult {
  allowed: boolean;
  reason?: string;
}

/**
 * Validates strict top-down delegation:
 * ZOE -> DIRECTOR -> MANAGER -> AMGR -> SUPERVISOR.
 * Rejects skipped-tier commands unless emergencyOverride is true.
 */
export function validateDelegationStep(
  fromTier: SanctumTierType,
  toTier: SanctumTierType,
  emergencyOverride = false,
): DelegationValidationResult {
  const fromIdx = TIER_ORDER.indexOf(fromTier);
  const toIdx = TIER_ORDER.indexOf(toTier);

  if (fromIdx === -1 || toIdx === -1) {
    return { allowed: false, reason: `Unknown tier: ${fromTier} -> ${toTier}` };
  }

  if (toIdx <= fromIdx) {
    return {
      allowed: false,
      reason: `Upward or lateral delegation forbidden (${fromTier} -> ${toTier})`,
    };
  }

  if (toIdx - fromIdx > 1 && !emergencyOverride) {
    return {
      allowed: false,
      reason: `Skipped-tier delegation (${fromTier} -> ${toTier}) requires EMERGENCY_OVERRIDE`,
    };
  }

  return { allowed: true };
}

/**
 * Maps an incoming intent/channel to the target department & frontline supervisor code.
 */
export function resolveTargetRoute(intent: string, sourceChannel: string): {
  department: string;
  directorCode: string;
  managerCode: string;
  amgrCode: string;
  supervisorCode: string;
} {
  const normalized = `${intent} ${sourceChannel}`.toLowerCase();

  if (normalized.includes('rera') || normalized.includes('renewal')) {
    return {
      department: 'Leasing',
      directorCode: 'DIR-01',
      managerCode: 'MGR-01-01',
      amgrCode: 'AMGR-01-01-01',
      supervisorCode: 'SUP-01-01-01-03',
    };
  }

  if (normalized.includes('damac') || normalized.includes('viewing')) {
    return {
      department: 'Leasing',
      directorCode: 'DIR-01',
      managerCode: 'MGR-01-01',
      amgrCode: 'AMGR-01-01-01',
      supervisorCode: 'SUP-01-01-01-02',
    };
  }

  return {
    department: 'Leasing',
    directorCode: 'DIR-01',
    managerCode: 'MGR-01-01',
    amgrCode: 'AMGR-01-01-01',
    supervisorCode: 'SUP-01-01-01-01',
  };
}
