// server/services/whatsapp/pairingHelpers.fp.ts (< 350 lines | AEG-042 & AEG-046)
export interface PairingRateLimitInfo {
  readonly isRateLimited: boolean;
  readonly retryAfterSeconds: number;
  readonly message: string;
}

export interface PairingCacheEntry {
  readonly phoneDigits: string;
  readonly pairingCode: string;
  readonly expiresAtIso: string;
}

export function sanitizePhoneForPairing(rawPhone: string): string {
  let digits = rawPhone.replace(/[^\d+]/g, '');
  if (digits.startsWith('+')) digits = digits.slice(1);
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (!/^\d{10,15}$/.test(digits)) {
    throw new Error('PAIRING_ERR:INVALID_E164_DIGIT_LENGTH');
  }
  return digits;
}

export function maskPhoneForLogs(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 7) return '***';
  return `+${digits.slice(0, 5)}***${digits.slice(-4)}`;
}

export function parsePairingRateLimitError(err: unknown): PairingRateLimitInfo {
  const msg = err instanceof Error ? err.message : String(err);
  const lower = msg.toLowerCase();
  const isRateLimited =
    lower.includes('too many') ||
    lower.includes('rate limit') ||
    lower.includes('429') ||
    lower.includes('try again later');
  if (!isRateLimited) {
    return { isRateLimited: false, retryAfterSeconds: 0, message: msg };
  }
  const match = msg.match(/(\d+)\s*(?:s|sec|seconds)/i);
  const baseSeconds = match ? Number(match[1]) : 60;
  return {
    isRateLimited: true,
    retryAfterSeconds: baseSeconds + 15,
    message: msg,
  };
}

export function formatPairingCacheEntry(
  phoneDigits: string,
  pairingCode: string,
  ttlMs: number,
  nowMs: number = Date.now()
): PairingCacheEntry {
  return Object.freeze({
    phoneDigits,
    pairingCode,
    expiresAtIso: new Date(nowMs + ttlMs).toISOString(),
  });
}
