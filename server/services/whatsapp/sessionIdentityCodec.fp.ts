import {
  FLEET_MASTER_DISK_SESSION_ID,
  FLEET_MASTER_PHONE_DIGITS,
  FLEET_MASTER_SESSION_ID,
} from './fleet.constants.js';
/**
 * sessionIdentityCodec.fp.ts — Pure FP identity normalizer for WhatsApp Fleet accounts.
 * Normalizes any phone format (`050...`, `+97150...`, `97150...`) or `session-master`
 * alias into a single `canonicalSimKey` and `canonicalFolderName` (`session-<phoneDigits>`)
 * to prevent duplicate sessions.
 * AEG-042 (<350 lines) | AEG-046 (Pure FP)
 */

export const MASTER_CANONICAL_KEY = FLEET_MASTER_DISK_SESSION_ID;
export const MASTER_CLIENT_ID = FLEET_MASTER_PHONE_DIGITS;

export interface CanonicalSessionIdentity {
  readonly canonicalSimKey: string;
  readonly canonicalFolderName: string;
  readonly clientId: string;
  readonly isMaster: boolean;
}

/**
 * Normalizes a raw UAE/international phone number into E.164 digits without `+` (e.g. `971505760056`).
 * Returns `null` if the input does not contain a valid 7-15 digit phone number.
 */
export function normalizePhoneDigits(raw: string): string | null {
  const digits = raw.replace(/\D/g, '');
  if (!digits) {
    return null;
  }
  // UAE local mobile format: 05XXXXXXXX -> 9715XXXXXXXX
  if (digits.length === 10 && digits.startsWith('05')) {
    return `971${digits.slice(1)}`;
  }
  // UAE 9-digit mobile without leading 0: 5XXXXXXXX -> 9715XXXXXXXX
  if (digits.length === 9 && digits.startsWith('5')) {
    return `971${digits}`;
  }
  if (digits.length >= 7 && digits.length <= 15) {
    return digits;
  }
  return null;
}

/**
 * Resolves any raw identifier (`session-master`, `master`, `0505760056`, `+971505760056`,
 * `session-971505760056`) into a single canonical identity (`session-${phoneDigits}`).
 * Master aliases and matching `masterPhone` resolve to `session-971505760056` / `971505760056`.
 */
export function resolveCanonicalIdentity(
  rawIdentifier: string,
  masterPhone?: string | null,
): CanonicalSessionIdentity {
  const trimmed = rawIdentifier.trim();
  if (!trimmed) {
    throw new Error('Cannot resolve canonical identity from empty identifier');
  }

  const lower = trimmed.toLowerCase();
  if (lower === 'master' || lower === FLEET_MASTER_SESSION_ID || lower === MASTER_CANONICAL_KEY) {
    return {
      canonicalSimKey: MASTER_CANONICAL_KEY,
      canonicalFolderName: MASTER_CANONICAL_KEY,
      clientId: MASTER_CLIENT_ID,
      isMaster: true,
    };
  }

  const phoneDigits = normalizePhoneDigits(trimmed);
  const masterDigits = masterPhone ? normalizePhoneDigits(masterPhone) : FLEET_MASTER_PHONE_DIGITS;

  if (phoneDigits && masterDigits && phoneDigits === masterDigits) {
    return {
      canonicalSimKey: MASTER_CANONICAL_KEY,
      canonicalFolderName: MASTER_CANONICAL_KEY,
      clientId: MASTER_CLIENT_ID,
      isMaster: true,
    };
  }

  if (phoneDigits) {
    const key = `session-${phoneDigits}`;
    return {
      canonicalSimKey: key,
      canonicalFolderName: key,
      clientId: phoneDigits,
      isMaster: false,
    };
  }

  const stripped = lower.startsWith('session-') ? lower.slice('session-'.length) : lower;
  const key = `session-${stripped}`;
  return {
    canonicalSimKey: key,
    canonicalFolderName: key,
    clientId: stripped,
    isMaster: false,
  };
}

/**
 * Deduplicates an array of items by `canonicalSimKey`, preserving the first occurrence
 * and pinning `session-971505760056` (master) first.
 */
export function deduplicateByCanonicalKey<T>(
  items: readonly T[],
  getRawKey: (item: T) => string,
  masterPhone?: string | null,
): T[] {
  const seen = new Map<string, T>();
  for (const item of items) {
    const { canonicalSimKey } = resolveCanonicalIdentity(getRawKey(item), masterPhone);
    if (!seen.has(canonicalSimKey)) {
      seen.set(canonicalSimKey, item);
    }
  }

  const result = Array.from(seen.entries());
  result.sort(([keyA], [keyB]) => {
    if (keyA === MASTER_CANONICAL_KEY) return -1;
    if (keyB === MASTER_CANONICAL_KEY) return 1;
    return keyA.localeCompare(keyB);
  });

  return result.map(([, item]) => item);
}
