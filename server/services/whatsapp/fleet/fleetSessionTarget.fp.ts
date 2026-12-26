/**
 * fleetSessionTarget.fp.ts — Pure dynamic SIM target resolver (12-Way FP).
 * Resolves any SIM identifier (tier alias, simId, phone, or session-* key)
 * dynamically from the pool config without hardcoding tier-as-ID.
 */

import { loadPoolAccountsConfig } from '../lindaPoolAccountsConfig.js';
import { maskSessionIdForLog } from '../sessionIdCodec.fp.js';
import { FLEET_MASTER_SESSION_ID } from '../fleet.constants.js';

export interface ResolvedFleetSessionTarget {
  readonly accountKey: string;
  readonly diskSessionId: string;
  readonly maskedId: string;
}

const MASTER_ALIASES = new Set(['master', FLEET_MASTER_SESSION_ID, 'sim-0', 'session-sim-0']);

function stripDigits(value: string): string {
  return value.replace(/^session-/i, '').replace(/^\+/, '').trim();
}

/**
 * Dynamically resolves a SIM target from pool accounts config.
 */
export function resolveFleetSessionTarget(rawTarget: string): ResolvedFleetSessionTarget {
  const trimmed = rawTarget.trim();
  const normalized = trimmed.toLowerCase();
  const accounts = loadPoolAccountsConfig() as Array<{
    phoneNumber?: string;
    account?: string;
    role?: string;
    tier?: string;
    simTier?: string;
  }>;

  const isMasterAlias = MASTER_ALIASES.has(normalized);
  const targetDigits = stripDigits(trimmed);

  const matched = isMasterAlias
    ? accounts.find(
        (a) =>
          a.role === 'MASTER' ||
          a.tier === 'PRIMARY_MASTER' ||
          a.simTier === 'PRIMARY_MASTER_CLOSER'
      ) ?? accounts[0]
    : accounts.find((a) => {
        const acct = String(a.account ?? a.phoneNumber ?? '');
        return acct === trimmed || stripDigits(acct) === targetDigits;
      });

  const accountKey = String(matched?.account ?? matched?.phoneNumber ?? targetDigits);
  const digits = stripDigits(accountKey);
  const diskSessionId = digits ? `session-${digits}` : trimmed;

  return {
    accountKey,
    diskSessionId,
    maskedId: maskSessionIdForLog(diskSessionId),
  };
}
