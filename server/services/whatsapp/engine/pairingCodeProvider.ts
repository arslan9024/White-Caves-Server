/**
 * pairingCodeProvider.ts — Phone-number-based 8-char pairing code fallback
 * with strict pre-flight gates:
 * 1. Phone format gate (exact digits with country code, no + or spaces)
 * 2. Session-initialized gate (client must be initialized, not disconnected)
 * 3. Rate-limit gate (max 3 requests per 10 minutes per phone number)
 */

export interface PairingResult {
  code: string;
  phoneNumber: string;
  expiresAt: Date;
}

interface PairableEngine {
  requestPairingCode?: (phoneNumber: string) => Promise<string>;
  getStatus?: () => string;
  isConnected?: () => boolean;
}

const PAIRING_CODE_TTL_MS = 60_000;
const PHONE_NUMBER_RE = /^\d{10,15}$/;
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const MAX_REQUESTS_PER_WINDOW = 3;

const pairingAttempts = new Map<string, number[]>();

/**
 * Normalize and validate a phone number to exact digits with country code
 * (no `+`, spaces, dashes, or leading `00`).
 */
export function normalizePairingPhone(raw: string): string {
  let digits = raw.replace(/[^0-9]/g, '').replace(/^00/, '');
  if (digits.startsWith('0') && digits.length === 10) {
    digits = `971${digits.slice(1)}`;
  }
  if (!PHONE_NUMBER_RE.test(digits)) {
    throw new Error(
      `Phone format mismatch "${raw}": WhatsApp requires 10–15 exact digits with country code (no + or spaces).`,
    );
  }
  return digits;
}

/**
 * Gate 2: Ensure the WhatsApp client/engine is initialized and not disconnected.
 */
function assertSessionInitialized(engine: PairableEngine | null | undefined): void {
  if (!engine || typeof engine.requestPairingCode !== 'function') {
    throw new Error(
      'Session not initialized: WhatsApp client is still starting up or does not support pairing codes.',
    );
  }
  if (typeof engine.getStatus === 'function') {
    const status = engine.getStatus();
    if (status === 'DISCONNECTED' || status === 'UNINITIALIZED' || status === 'ERROR') {
      throw new Error(
        `Session not initialized: WhatsApp client status is ${status}. Start or reconnect the session first.`,
      );
    }
  }
}

export class PairingRateLimitError extends Error {
  public readonly retryAfterSeconds: number;
  public readonly code = 'PAIRING_RATE_LIMIT';

  constructor(retryAfterSeconds: number) {
    super(
      `WhatsApp rate limit: too many pairing-code requests. Wait ${retryAfterSeconds}s before trying again.`,
    );
    this.name = 'PairingRateLimitError';
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

/**
 * Gate 3: Enforce a per-phone sliding-window rate limit (max 3 requests / 10 min)
 * to prevent WhatsApp from rejecting codes or temporarily banning pairing.
 * Never auto-retries on rate limits.
 */
function assertPairingRateLimit(normalizedPhone: string, now = Date.now()): void {
  const recent = (pairingAttempts.get(normalizedPhone) ?? []).filter(
    (ts) => now - ts < RATE_LIMIT_WINDOW_MS,
  );
  if (recent.length >= MAX_REQUESTS_PER_WINDOW) {
    const oldest = recent[0];
    const waitSec = Math.ceil((RATE_LIMIT_WINDOW_MS - (now - oldest)) / 1000);
    throw new PairingRateLimitError(waitSec);
  }
  recent.push(now);
  pairingAttempts.set(normalizedPhone, recent);
}

/**
 * Test helper to reset in-memory pairing rate-limit state.
 */
export function resetPairingRateLimitsForTest(): void {
  pairingAttempts.clear();
}

/**
 * Request an 8-character pairing code for the given phone number.
 */
export async function requestPairingCode(
  engine: PairableEngine,
  phoneNumber: string,
): Promise<PairingResult> {
  assertSessionInitialized(engine);
  const normalized = normalizePairingPhone(phoneNumber);
  assertPairingRateLimit(normalized);

  const code = await engine.requestPairingCode!(normalized);

  return {
    code,
    phoneNumber: normalized,
    expiresAt: new Date(Date.now() + PAIRING_CODE_TTL_MS),
  };
}
