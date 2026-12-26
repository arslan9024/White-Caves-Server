/**
 * lindaPoolAccountsConfig.ts — Pool account loader, persistence, and policy sync
 * for White Caves WhatsApp SIM pool (`whatsapp-accounts.json`).
 * AEG-042 (<350 lines) | AEG-047 (Zero unsafe any)
 */

import fs from 'node:fs';
import path from 'node:path';
import { CANONICAL_10_SIM_FLEET, PRIMARY_MASTER_PHONE, type SimTier } from './leasingSimOutreachFormula.js';
import { deduplicatePoolAccountsByPhone } from './lindaPoolAccountsConfig.fp.js';
import { parseCanonicalSimIndex } from './fleet/fleetCanonicalIndex.fp.js';
import {
  SOVEREIGN_MASTER_PHONE_E164,
  SOVEREIGN_MASTER_SIM_ID,
  SOVEREIGN_MASTER_SIM_INDEX,
} from './fleet/fleetRoles.constants.js';
import type { FleetSimPolicyRecord, FleetSimRoleTier } from './fleet/fleetRoles.types.js';
import { createLogger } from '../../utils/logger.js';

const log = createLogger('LindaPoolConfig');

export interface PoolAccountConfig {
  id: string;
  simIndex?: number;
  phoneNumber: string;
  sessionId: string;
  displayName: string;
  role: 'master' | 'employee' | 'servant';
  simTier: SimTier;
  hourlyLimit: number;
}

export const normalizePhoneDigits = (phone: string): string => String(phone || '').replace(/\D/g, '');

export const isPrimaryMasterAccount = (account: Pick<PoolAccountConfig, 'phoneNumber' | 'simTier'>): boolean =>
  account.simTier === 'PRIMARY_MASTER_CLOSER' ||
  normalizePhoneDigits(account.phoneNumber) === normalizePhoneDigits(PRIMARY_MASTER_PHONE);

const DEFAULT_10_SIM_ACCOUNTS: PoolAccountConfig[] = deduplicatePoolAccountsByPhone(
  CANONICAL_10_SIM_FLEET.map((s) => ({
    id: s.id,
    phoneNumber: s.phoneNumber,
    sessionId: s.sessionId,
    displayName: s.displayName,
    role: (s.tier === 'PRIMARY_MASTER_CLOSER' ? 'master' : 'servant') as PoolAccountConfig['role'],
    simTier: s.tier,
    hourlyLimit: s.hourlyCap,
  })),
);

function getDefaultConfigPath(): string {
  return path.resolve(process.cwd(), 'data/app/whatsapp-accounts.json');
}

let inMemoryPoolAccounts: PoolAccountConfig[] | null = null;

export function savePoolAccountsConfig(
  accounts: PoolAccountConfig[],
  configPath?: string,
): void {
  const deduped = deduplicatePoolAccountsByPhone(accounts);
  if (!configPath) {
    inMemoryPoolAccounts = deduped;
    return;
  }
  try {
    const dir = path.dirname(configPath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const payload = {
      accounts: deduped,
      masterAccount: deduped.find((a) => a.role === 'master')?.id || SOVEREIGN_MASTER_SIM_ID,
      totalAccounts: deduped.length,
      policy: 'Multi-Role White Caves WhatsApp Pool (Master / Employee / Servant / Hunter)',
      lastUpdated: new Date().toISOString(),
      version: '3.1.0',
    };
    fs.writeFileSync(configPath, JSON.stringify(payload, null, 2), 'utf8');
  } catch (err: unknown) {
    log.error('Failed saving whatsapp-accounts.json', err);
  }
}

export function loadPoolAccountsConfig(configPath?: string): PoolAccountConfig[] {
  if (!configPath) {
    return deduplicatePoolAccountsByPhone(inMemoryPoolAccounts ?? DEFAULT_10_SIM_ACCOUNTS);
  }
  try {
    if (fs.existsSync(configPath)) {
      const parsed = JSON.parse(fs.readFileSync(configPath, 'utf8')) as {
        accounts?: Array<Record<string, unknown>>;
      };
      if (Array.isArray(parsed?.accounts) && parsed.accounts.length > 0) {
        const mapped: PoolAccountConfig[] = parsed.accounts.map((a, idx) => {
          const phoneNumber = String(a.phoneNumber ?? '');
          const isMaster =
            a.simTier === 'PRIMARY_MASTER_CLOSER' ||
            normalizePhoneDigits(phoneNumber) === normalizePhoneDigits(PRIMARY_MASTER_PHONE);
          const rawSimIndex = typeof a.simIndex === 'number' ? a.simIndex : parseCanonicalSimIndex(a.id);
          return {
            id: String(a.id || `sim-${String(idx + 1).padStart(2, '0')}`),
            ...(rawSimIndex !== null ? { simIndex: rawSimIndex } : {}),
            phoneNumber,
            sessionId: String(a.sessionId || `session-${normalizePhoneDigits(phoneNumber)}`),
            displayName: String(a.displayName || phoneNumber),
            role: isMaster ? 'master' : a.role === 'employee' ? 'employee' : 'servant',
            simTier: isMaster ? 'PRIMARY_MASTER_CLOSER' : 'HUNTER_OUTREACH',
            hourlyLimit: Number(a.hourlyLimit || (isMaster ? 25 : 18)),
          };
        });
        const deduped = deduplicatePoolAccountsByPhone(mapped);
        if (deduped.length < mapped.length) {
          log.warn(`Auto-healing ${mapped.length - deduped.length} duplicate SIM entry(ies) in ${path.basename(configPath)}`);
          savePoolAccountsConfig(deduped, configPath);
        }
        return deduped;
      }
    }
  } catch (err: unknown) {
    log.warn('Failed reading whatsapp-accounts.json, using canonical 10-SIM defaults', err);
  }
  return deduplicatePoolAccountsByPhone(DEFAULT_10_SIM_ACCOUNTS);
}

function mapRoleTierToPoolFields(roleTier: FleetSimRoleTier): {
  role: PoolAccountConfig['role'];
  simTier: SimTier;
  hourlyLimit: number;
} {
  if (roleTier === 'SOVEREIGN_MASTER') {
    return { role: 'master', simTier: 'PRIMARY_MASTER_CLOSER', hourlyLimit: 25 };
  }
  if (roleTier === 'MASTER_HELPER') {
    return { role: 'servant', simTier: 'HUNTER_OUTREACH', hourlyLimit: 20 };
  }
  return { role: 'servant', simTier: 'HUNTER_OUTREACH', hourlyLimit: 18 };
}

/**
 * Syncs a FleetSimPolicyRecord add/update/role change into `whatsapp-accounts.json`.
 */
export function syncPoolAccountFromPolicy(
  policy: Pick<
    FleetSimPolicyRecord,
    'simIndex' | 'simId' | 'sessionId' | 'displayName' | 'roleTier'
  >,
  opts?: { phoneNumber?: string; configPath?: string },
): PoolAccountConfig[] {
  const configPath = opts?.configPath ?? getDefaultConfigPath();
  const accounts = loadPoolAccountsConfig(configPath);
  const mapped = mapRoleTierToPoolFields(policy.roleTier);
  const providedDigits = opts?.phoneNumber ? normalizePhoneDigits(opts.phoneNumber) : '';

  const matchIdx = accounts.findIndex(
    (a) =>
      a.id === policy.simId ||
      a.simIndex === policy.simIndex ||
      a.sessionId === policy.sessionId ||
      (policy.simIndex === SOVEREIGN_MASTER_SIM_INDEX && isPrimaryMasterAccount(a)) ||
      (providedDigits && normalizePhoneDigits(a.phoneNumber) === providedDigits),
  );

  const existing = matchIdx >= 0 ? accounts[matchIdx] : undefined;
  const resolvedPhone =
    opts?.phoneNumber ||
    existing?.phoneNumber ||
    (policy.simIndex === SOVEREIGN_MASTER_SIM_INDEX
      ? SOVEREIGN_MASTER_PHONE_E164
      : `+000000${String(policy.simIndex).padStart(4, '0')}`);

  const updatedEntry: PoolAccountConfig = {
    id: policy.simId,
    simIndex: policy.simIndex,
    phoneNumber: resolvedPhone,
    sessionId: policy.sessionId,
    displayName: policy.displayName,
    role: mapped.role,
    simTier: mapped.simTier,
    hourlyLimit: existing?.hourlyLimit ?? mapped.hourlyLimit,
  };

  const next = [...accounts];
  if (matchIdx >= 0) {
    next[matchIdx] = updatedEntry;
  } else {
    next.push(updatedEntry);
  }

  const deduped = deduplicatePoolAccountsByPhone(next);
  savePoolAccountsConfig(deduped, configPath);
  return deduped;
}

/**
 * Removes a deleted SIM from `whatsapp-accounts.json` while permanently protecting `sim-0`.
 */
export function removePoolAccountBySim(
  simIdOrIndex: string | number,
  opts?: { configPath?: string },
): PoolAccountConfig[] {
  const configPath = opts?.configPath ?? getDefaultConfigPath();
  const accounts = loadPoolAccountsConfig(configPath);
  const parsedIndex = parseCanonicalSimIndex(simIdOrIndex);
  if (parsedIndex === SOVEREIGN_MASTER_SIM_INDEX) {
    return accounts;
  }

  const rawKey = String(simIdOrIndex).trim();
  const filtered = accounts.filter((acc) => {
    if (isPrimaryMasterAccount(acc) || acc.simIndex === SOVEREIGN_MASTER_SIM_INDEX) {
      return true;
    }
    if (parsedIndex !== null && acc.simIndex === parsedIndex) {
      return false;
    }
    return (
      acc.id !== rawKey &&
      acc.sessionId !== rawKey &&
      acc.sessionId !== `session-${rawKey}`
    );
  });

  savePoolAccountsConfig(filtered, configPath);
  return filtered;
}
