/**
 * cleanupOrphanedSim0.fp.ts — Pure FP predicates and MSISDN masking for orphaned sim-0 cleanup.
 * AEG-042 (<350 lines, pure FP slice) | AEG-043-P (never logs full MSISDNs)
 */

import {
  INVALID_SESSION_IDS,
  MASKED_INVALID,
  MASKED_NONE,
  PHONE_SUFFIX_LENGTH,
  PROTECTED_PHONE_SUFFIXES,
  SESSION_DIR_PREFIX,
} from './cleanupOrphanedSim0.constants.js';

export interface FleetSessionCandidate {
  id: string;
  simId: string;
  sessionId: string;
  state: string;
  authDirPath: string;
  sim: {
    simId: string;
    phoneE164: string;
  } | null;
}

export const extractPhoneSuffix = (value?: string | null): string => {
  if (!value) return '';
  const digits = value.replace(/\D/g, '');
  return digits.length >= PHONE_SUFFIX_LENGTH ? digits.slice(-PHONE_SUFFIX_LENGTH) : '';
};

export const maskPhone = (value?: string | null): string => {
  if (!value) return MASKED_NONE;
  const suffix = extractPhoneSuffix(value);
  return suffix ? `***${suffix}` : MASKED_INVALID;
};

export const isProtectedPhone = (value?: string | null): boolean => {
  const suffix = extractPhoneSuffix(value);
  return suffix.length === PHONE_SUFFIX_LENGTH && PROTECTED_PHONE_SUFFIXES.has(suffix);
};

export const isInvalidSessionId = (sessionId: string): boolean => {
  const normalized = sessionId.trim().toLowerCase();
  return INVALID_SESSION_IDS.has(normalized);
};

export const isProtectedSessionRecord = (record: FleetSessionCandidate): boolean =>
  isProtectedPhone(record.sim?.phoneE164) ||
  isProtectedPhone(record.simId) ||
  isProtectedPhone(record.sessionId);

export const isOrphanedSessionRecord = (record: FleetSessionCandidate): boolean => {
  if (isProtectedSessionRecord(record)) {
    return false;
  }
  return isInvalidSessionId(record.sessionId) || isInvalidSessionId(record.simId);
};

export const isOrphanedAuthDirName = (
  dirName: string,
  protectedSessionIds: ReadonlySet<string>,
): boolean => {
  const rawId = dirName.startsWith(SESSION_DIR_PREFIX)
    ? dirName.slice(SESSION_DIR_PREFIX.length)
    : dirName;
  if (protectedSessionIds.has(rawId.trim().toLowerCase())) {
    return false;
  }
  return isInvalidSessionId(rawId);
};
