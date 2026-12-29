/**
 * lindaPoolAccountsConfig.ts — Pool account loader, persistence, and policy sync
 * for White Caves WhatsApp fleet (`whatsapp-accounts.json`), keyed by canonical `phoneDigits`.
 * AEG-042 (<350 lines) | AEG-047 (Zero unsafe any) | TURING-SSOT-021
 */

import fs from 'node:fs';
import path from 'node:path';
import { CANONICAL_10_SIM_FLEET, PRIMARY_MASTER_PHONE, type SimTier } from './leasingSimOutreachFormula.js';
import { deduplicatePoolAccountsByPhone } from './lindaPoolAccountsConfig.fp.js';
import {
  isSovereignMasterPhone,
  normalizePhoneDigits as normalizeCanonicalPhoneDigits,
} from './fleet/fleetCanonicalIndex.fp.js';
import { FLEET_MASTER_PHONE_DIGITS } from './fleet.constants.js';
import {
  CANONICAL_PHONE_DIGITS_REGEX,
  SOVEREIGN_MASTER_DIGITS,
} from './fleet/fleetRoles.constants.js';
import type { FleetSimPolicyRecord, FleetSimRoleTier } from './fleet/fleetRoles.types.js';
import { createLogger } from '../../utils/logger.js';

const log = createLogger('LindaPoolConfig');

export interface PoolAccountConfig {
  id: string;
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
  CANONICAL_10_SIM_FLEET.map((s) => {
    const digits = normalizePhoneDigits(s.phoneNumber);
    return {
      id: digits,
      phoneNumber: s.phoneNumber,
      sessionId: `session-${digits}`,
      displayName: s.displayName,
      role: (s.tier === 'PRIMARY_MASTER_CLOSER' ? 'master' : 'servant') as PoolAccountConfig['role'],
      simTier: s.tier,
      hourlyLimit: s.hourlyCap,
    };
  }),
);

function getDefaultConfigPath(): string {
  return path.resolve(process.cwd(), 'data/app/whatsapp-accounts.json');
}

let inMemoryPoolAccounts: PoolAccountConfig[] | null = null;

function resolveCanonicalPoolDigits(raw: unknown): string | null {
  const str = String(raw ?? '').trim();
  if (!str) return null;
  const canonical = normalizeCanonicalPhoneDigits(str);
  if (canonical && CANONICAL_PHONE_DIGITS_REGEX.test(canonical)) {
    return canonical;
  }
  const rawDigits = normalizePhoneDigits(str);
  return CANONICAL_PHONE_DIGITS_REGEX.test(rawDigits) ? rawDigits : null;
}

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
    const masterAcc = deduped.find((a) => a.role === 'master');
    const masterDigits = masterAcc ? normalizePhoneDigits(masterAcc.phoneNumber) : FLEET_MASTER_PHONE_DIGITS;
    const payload = {
      accounts: deduped,
      masterAccount: masterDigits || FLEET_MASTER_PHONE_DIGITS,
      totalAccounts: deduped.length,
      policy: 'Multi-Role White Caves WhatsApp Pool (Master / Employee / Servant / Hunter)',
      lastUpdated: new Date().toISOString(),
      version: '3.2.0',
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
        let skippedUnresolvable = 0;
        const mapped: PoolAccountConfig[] = [];
        for (const a of parsed.accounts) {
          const digits =
            resolveCanonicalPoolDigits(a.phoneNumber) ??
            resolveCanonicalPoolDigits(a.id) ??
            resolveCanonicalPoolDigits(a.sessionId);
          if (!digits) {
            skippedUnresolvable += 1;
            log.warn('Quarantining unresolvable pool account entry without valid phoneDigits', {
              displayName: String(a.displayName ?? ''),
            });
            continue;
          }
          const rawPhone = String(a.phoneNumber ?? '').trim();
          const phoneNumber = rawPhone.startsWith('+') ? rawPhone : `+${digits}`;
          const isMaster =
            a.simTier === 'PRIMARY_MASTER_CLOSER' ||
            digits === SOVEREIGN_MASTER_DIGITS ||
            digits === normalizePhoneDigits(PRIMARY_MASTER_PHONE);
          mapped.push({
            id: digits,
            phoneNumber,
            sessionId: `session-${digits}`,
            displayName: String(a.displayName || phoneNumber),
            role: isMaster ? 'master' : a.role === 'employee' ? 'employee' : 'servant',
            simTier: isMaster ? 'PRIMARY_MASTER_CLOSER' : 'HUNTER_OUTREACH',
            hourlyLimit: Number(a.hourlyLimit || (isMaster ? 25 : 18)),
          });
        }
        const deduped = deduplicatePoolAccountsByPhone(mapped);
        if (skippedUnresolvable > 0 || deduped.length < mapped.length) {
          log.warn(`Auto-healing ${skippedUnresolvable + (mapped.length - deduped.length)} invalid/duplicate entry(ies) in ${path.basename(configPath)}`);
          savePoolAccountsConfig(deduped, configPath);
        }
        return deduped;
      }
    }
  } catch (err: unknown) {
    log.warn('Failed reading whatsapp-accounts.json, using canonical 10-account defaults', err);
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
    'phoneDigits' | 'sessionId' | 'displayName' | 'roleTier'
  >,
  opts?: { phoneNumber?: string; configPath?: string },
): PoolAccountConfig[] {
  const configPath = opts?.configPath ?? getDefaultConfigPath();
  const accounts = loadPoolAccountsConfig(configPath);
  const mapped = mapRoleTierToPoolFields(policy.roleTier);
  const resolvedDigits =
    resolveCanonicalPoolDigits(policy.phoneDigits) ??
    resolveCanonicalPoolDigits(opts?.phoneNumber) ??
    resolveCanonicalPoolDigits(policy.sessionId);

  if (!resolvedDigits) {
    log.warn('Skipping syncPoolAccountFromPolicy for unresolvable phoneDigits');
    return accounts;
  }

  const matchIdx = accounts.findIndex(
    (a) =>
      a.id === resolvedDigits ||
      a.sessionId === policy.sessionId ||
      normalizePhoneDigits(a.phoneNumber) === resolvedDigits ||
      (isSovereignMasterPhone(resolvedDigits) && isPrimaryMasterAccount(a)),
  );

  const existing = matchIdx >= 0 ? accounts[matchIdx] : undefined;
  const resolvedPhone =
    (opts?.phoneNumber && normalizePhoneDigits(opts.phoneNumber) ? opts.phoneNumber : undefined) ??
    existing?.phoneNumber ??
    `+${resolvedDigits}`;

  const updatedEntry: PoolAccountConfig = {
    id: resolvedDigits,
    phoneNumber: resolvedPhone,
    sessionId: `session-${resolvedDigits}`,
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
 * Removes a deleted account from `whatsapp-accounts.json` while permanently protecting Sovereign Master.
 */
export function removePoolAccountBySim(
  phoneIdentifier: string,
  opts?: { configPath?: string },
): PoolAccountConfig[] {
  const configPath = opts?.configPath ?? getDefaultConfigPath();
  const accounts = loadPoolAccountsConfig(configPath);
  if (isSovereignMasterPhone(phoneIdentifier)) {
    return accounts;
  }

  const rawKey = String(phoneIdentifier).trim();
  const targetDigits = resolveCanonicalPoolDigits(rawKey);
  if (targetDigits && targetDigits === FLEET_MASTER_PHONE_DIGITS) {
    return accounts;
  }

  const filtered = accounts.filter((acc) => {
    if (isPrimaryMasterAccount(acc)) {
      return true;
    }
    const accDigits = normalizePhoneDigits(acc.phoneNumber);
    if (targetDigits && (accDigits === targetDigits || acc.id === targetDigits)) {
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
