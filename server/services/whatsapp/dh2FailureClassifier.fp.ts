/**
 * dh2FailureClassifier.fp.ts
 * Pure functional failure classifier & exponential backoff calculator for DH2 WhatsApp campaigns.
 * Separates permanent failures (no_whatsapp, dnc_suppressed, invalid JID) from transient
 * transport/session/rate-limit failures so transient leads can be safely re-queued.
 *
 * Standard: AEG-042 (< 350 lines), AEG-046 (Pure FP — zero side effects, zero class state).
 */

export type Dh2FailureDisposition = 'PERMANENT' | 'TRANSIENT';

export interface Dh2FailureClassification {
  disposition: Dh2FailureDisposition;
  retryable: boolean;
  category:
    | 'no_whatsapp'
    | 'dnc_suppressed'
    | 'invalid_jid'
    | 'skipped_history'
    | 'rate_limit'
    | 'session_or_transport'
    | 'unknown_transient';
  normalizedReason: string;
}

export interface Dh2LedgerLikeEntry {
  status?: string;
  error?: string | null;
  reason?: string | null;
  retryCount?: number;
}

const PERMANENT_STATUSES = new Set([
  'no_whatsapp',
  'dnc_suppressed',
  'skipped_history',
  'invalid_jid',
]);

const PERMANENT_REASON_PATTERNS: ReadonlyArray<{
  category: Dh2FailureClassification['category'];
  pattern: RegExp;
}> = [
  { category: 'no_whatsapp', pattern: /(no whatsapp|not registered|no lid|invalid wid)/i },
  { category: 'dnc_suppressed', pattern: /(dnc|opt[- ]?out|suppressed|do not contact|unsubscribe)/i },
  { category: 'invalid_jid', pattern: /(invalid_uae_mobile|invalid jid|invalid phone|malformed number)/i },
  { category: 'skipped_history', pattern: /(existing conversation|skipped_history|human takeover)/i },
];

const RATE_LIMIT_PATTERN = /(rate[- ]?limit|too many|429|throttle|cooldown|daily cap)/i;

export const classifyDh2Failure = (
  entry: Dh2LedgerLikeEntry
): Dh2FailureClassification => {
  const status = String(entry.status || '').trim().toLowerCase();
  const rawReason = String(entry.error || entry.reason || '').trim();
  const normalizedReason = rawReason || 'transient_transport_or_session_drop';

  if (PERMANENT_STATUSES.has(status)) {
    const category =
      status === 'no_whatsapp'
        ? 'no_whatsapp'
        : status === 'dnc_suppressed'
          ? 'dnc_suppressed'
          : status === 'skipped_history'
            ? 'skipped_history'
            : 'invalid_jid';
    return { disposition: 'PERMANENT', retryable: false, category, normalizedReason };
  }

  for (const rule of PERMANENT_REASON_PATTERNS) {
    if (rule.pattern.test(normalizedReason)) {
      return {
        disposition: 'PERMANENT',
        retryable: false,
        category: rule.category,
        normalizedReason,
      };
    }
  }

  if (RATE_LIMIT_PATTERN.test(normalizedReason)) {
    return {
      disposition: 'TRANSIENT',
      retryable: true,
      category: 'rate_limit',
      normalizedReason,
    };
  }

  return {
    disposition: 'TRANSIENT',
    retryable: true,
    category: rawReason ? 'session_or_transport' : 'unknown_transient',
    normalizedReason,
  };
};

export const isRetryableDh2Entry = (entry: Dh2LedgerLikeEntry): boolean => {
  const status = String(entry.status || '').trim().toLowerCase();
  if (status === 'sent') return false;
  return classifyDh2Failure(entry).retryable;
};

export const computeRetryBackoffMs = (
  attempt: number,
  baseDelayMs = 30_000,
  maxDelayMs = 3_600_000
): number => {
  const safeAttempt = Math.max(0, Math.floor(attempt));
  const rawDelay = baseDelayMs * Math.pow(2, safeAttempt);
  return Math.min(rawDelay, maxDelayMs);
};

export const partitionDh2Failures = <T extends Dh2LedgerLikeEntry>(
  entries: ReadonlyArray<T>
): { retryable: T[]; permanent: T[] } => {
  const retryable: T[] = [];
  const permanent: T[] = [];
  for (const entry of entries) {
    if (String(entry.status || '').trim().toLowerCase() === 'sent') continue;
    if (classifyDh2Failure(entry).retryable) {
      retryable.push(entry);
    } else {
      permanent.push(entry);
    }
  }
  return { retryable, permanent };
};
