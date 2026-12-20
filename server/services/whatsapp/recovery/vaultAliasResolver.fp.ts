/**
 * vaultAliasResolver.fp.ts — Universal fail-closed alias resolver mapping any SIM identifier
 * (simId, sessionId, phoneE164, maskedMsisdn) to its canonical backup directory key.
 * AEG-042 (<350 lines, pure FP) | AEG-043-P (never logs raw MSISDNs)
 */

const SESSION_PREFIX = 'session-';
const SUFFIX_LEN = 4;

export interface VaultAliasInput {
  simId: string;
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

const extractDigits = (value?: string | null): string =>
  value ? value.replace(/\D/g, '') : '';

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
  }

  // 1. Exact match on simId or sessionId (with or without session- prefix)
  for (const candidate of [input.simId, input.sessionId]) {
    if (!candidate) continue;
    const hit = byNormalized.get(normalize(candidate)) ?? byNormalized.get(stripPrefix(candidate));
    if (hit) {
      return { resolvedKey: hit, strategy: 'EXACT' };
    }
  }

  // 2. Exact digits match on phoneE164
  const phoneDigits = extractDigits(input.phoneE164);
  if (phoneDigits.length >= SUFFIX_LEN) {
    const hit = available.find((key) => extractDigits(key) === phoneDigits);
    if (hit) {
      return { resolvedKey: hit, strategy: 'DIGITS' };
    }
  }

  // 3. Unique 4-digit suffix match (fail-closed if more than 1 backup matches)
  const suffixes = new Set<string>(
    [input.phoneE164, input.maskedMsisdn, input.simId, input.sessionId]
      .map(extractSuffix)
      .filter((s) => s.length === SUFFIX_LEN),
  );

  for (const suffix of suffixes) {
    const matches = available.filter((key) => extractSuffix(key) === suffix);
    if (matches.length === 1) {
      return { resolvedKey: matches[0], strategy: 'UNIQUE_SUFFIX' };
    }
  }

  return { resolvedKey: null, strategy: 'NONE' };
};
