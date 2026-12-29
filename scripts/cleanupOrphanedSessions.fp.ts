/**
 * cleanupOrphanedSessions.fp.ts — Pure FP predicates and MSISDN masking for orphaned session cleanup.
 * AEG-042 (<350 lines, pure FP slice) | AEG-043-P (never logs full MSISDNs)
 */

import {
  CONTROL_SESSION_ID,
  INVALID_SESSION_IDS,
  MASKED_INVALID,
  MASKED_NONE,
  PHONE_SUFFIX_LENGTH,
  PROTECTED_PHONE_SUFFIXES,
  SESSION_DIR_PREFIX,
  UNDER_REVIEW_STATUS,
} from './cleanupOrphanedSessions.constants.js';

export interface FleetSessionCandidate {
  id: string;
  phoneDigits: string | null;
  sessionId: string;
  state: string;
  authDirPath: string;
  sim: {
    phoneDigits: string;
    phoneE164: string;
  } | null;
}

export interface FleetPolicyGuardCandidate {
  phoneDigits: string;
  sessionId: string;
  maskedMsisdn: string;
  roleTier: string;
  approvalStatus: string;
  isLocked: boolean;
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

export const isControlSessionRecord = (
  record: Pick<FleetSessionCandidate, 'sessionId' | 'phoneDigits'>,
): boolean => record.sessionId.trim().toLowerCase() === CONTROL_SESSION_ID;

export const isUnderReviewPolicy = (
  policy: Pick<FleetPolicyGuardCandidate, 'approvalStatus' | 'isLocked'>,
): boolean => policy.approvalStatus === UNDER_REVIEW_STATUS || policy.isLocked;

export const isProtectedSessionRecord = (record: FleetSessionCandidate): boolean =>
  isControlSessionRecord(record) ||
  isProtectedPhone(record.sim?.phoneE164) ||
  isProtectedPhone(record.phoneDigits) ||
  isProtectedPhone(record.sessionId);

export const collectProtectedSessionIds = (
  policies: readonly FleetPolicyGuardCandidate[],
  sessions: readonly FleetSessionCandidate[],
  baseProtectedIds: ReadonlySet<string>,
): ReadonlySet<string> => {
  const protectedIds = new Set<string>(baseProtectedIds);
  protectedIds.add(CONTROL_SESSION_ID);

  for (const policy of policies) {
    if (!isUnderReviewPolicy(policy)) continue;
    for (const raw of [policy.phoneDigits, policy.sessionId, policy.maskedMsisdn]) {
      if (!raw) continue;
      const norm = raw.trim().toLowerCase();
      protectedIds.add(norm);
      if (norm.startsWith(SESSION_DIR_PREFIX)) {
        protectedIds.add(norm.slice(SESSION_DIR_PREFIX.length));
      }
    }
  }

  for (const session of sessions) {
    if (!isProtectedSessionRecord(session)) continue;
    protectedIds.add(session.sessionId.trim().toLowerCase());
    if (session.phoneDigits) {
      protectedIds.add(session.phoneDigits.trim().toLowerCase());
    }
    if (session.sim?.phoneDigits) {
      protectedIds.add(session.sim.phoneDigits.trim().toLowerCase());
    }
  }

  return protectedIds;
};

export const isOrphanedSessionRecord = (record: FleetSessionCandidate): boolean => {
  if (isProtectedSessionRecord(record)) {
    return false;
  }
  return (
    isInvalidSessionId(record.sessionId) ||
    (record.phoneDigits !== null && isInvalidSessionId(record.phoneDigits))
  );
};

export const isOrphanedAuthDirName = (
  dirName: string,
  protectedSessionIds: ReadonlySet<string>,
): boolean => {
  const rawId = dirName.startsWith(SESSION_DIR_PREFIX)
    ? dirName.slice(SESSION_DIR_PREFIX.length)
    : dirName;
  const normalized = rawId.trim().toLowerCase();
  if (normalized === CONTROL_SESSION_ID || protectedSessionIds.has(normalized)) {
    return false;
  }
  return isInvalidSessionId(rawId);
};
