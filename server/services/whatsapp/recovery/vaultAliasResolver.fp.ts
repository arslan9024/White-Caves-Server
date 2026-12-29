/**
 * vaultAliasResolver.fp.ts — Universal fail-closed alias resolver mapping any canonical
 * phoneDigits identifier (phoneDigits, sessionId, phoneE164, maskedMsisdn, or `'master'`)
 * to its canonical backup directory/archive key strictly by `phoneDigits`.
 * AEG-042 (<350 lines, pure FP) | AEG-043-P (never logs raw MSISDNs)
 */

import { FLEET_MASTER_PHONE_DIGITS } from '../fleet.constants.js';
import { isMasterAlias } from '../sessionIdCodec.fp.js';

const SESSION_PREFIX = 'session-';
const SUFFIX_LEN = 4;

export interface VaultAliasInput {
  phoneDigits?: string | null;
  sessionId?: string | null;
  phoneE164?: string | null;
  maskedMsisdn?: string | null;
  availableBackupKeys: readonly string[];
}

export interface VaultAliasResolution {
  resolvedKey: string | null;
  strategy: 'EXACT' | 'DIGITS' | 'UNIQUE_SUFFIX' | 'NONE';
}

const normalize = (value: string): string => value.trim().toLowerCase();

const stripPrefix = (value: string): string => {
  const norm = normalize(value);
  return norm.startsWith(SESSION_PREFIX) ? norm.slice(SESSION_PREFIX.length) : norm;
};

const stripArchiveExt = (value: string): string =>
  value.replace(/\.(?:tar\.gz(?:\.sha256)?|sha256)$/i, '');

const extractDigits = (value?: string | null): string => {
  if (!value) return '';
  if (isMasterAlias(value, FLEET_MASTER_PHONE_DIGITS)) {
    return FLEET_MASTER_PHONE_DIGITS;
  }
  return value.replace(/\D/g, '');
};

const extractSuffix = (value?: string | null): string => {
  const digits = extractDigits(value);
  return digits.length >= SUFFIX_LEN ? digits.slice(-SUFFIX_LEN) : '';
};

export const resolveVaultKeyForSim = (input: VaultAliasInput): VaultAliasResolution => {
  const available = input.availableBackupKeys.filter((k) => k.trim().length > 0);
  if (available.length === 0) {
    return { resolvedKey: null, strategy: 'NONE' };
  }

  const byNormalized = new Map<string, string>();
  for (const key of available) {
    byNormalized.set(normalize(key), key);
    byNormalized.set(stripPrefix(key), key);
    byNormalized.set(stripPrefix(stripArchiveExt(key)), key);
  }

  // 1. Exact match on phoneDigits, sessionId, or master alias (mapped to FLEET_MASTER_PHONE_DIGITS)
  for (const candidate of [input.phoneDigits, input.sessionId]) {
    if (!candidate) continue;
    const canonical = isMasterAlias(candidate, FLEET_MASTER_PHONE_DIGITS)
      ? FLEET_MASTER_PHONE_DIGITS
      : candidate;
    const hit =
      byNormalized.get(normalize(canonical)) ??
      byNormalized.get(stripPrefix(canonical)) ??
      byNormalized.get(stripPrefix(stripArchiveExt(canonical)));
    if (hit) {
      return { resolvedKey: hit, strategy: 'EXACT' };
    }
  }

  // 2. Exact digits match on phoneDigits / phoneE164 / sessionId
  for (const candidate of [input.phoneDigits, input.phoneE164, input.sessionId]) {
    const digits = extractDigits(candidate);
    if (digits.length >= 7) {
      const hit = available.find((key) => extractDigits(stripArchiveExt(key)) === digits);
      if (hit) {
        return { resolvedKey: hit, strategy: 'DIGITS' };
      }
    }
  }

  // 3. Unique 4-digit suffix match (fail-closed if more than 1 backup matches)
  const suffixes = new Set<string>(
    [input.phoneE164, input.maskedMsisdn, input.phoneDigits, input.sessionId]
      .map(extractSuffix)
      .filter((s) => s.length === SUFFIX_LEN),
  );

  for (const suffix of suffixes) {
    const matches = available.filter((key) => extractSuffix(stripArchiveExt(key)) === suffix);
    if (matches.length === 1) {
      return { resolvedKey: matches[0], strategy: 'UNIQUE_SUFFIX' };
    }
  }

  return { resolvedKey: null, strategy: 'NONE' };
};
