// server/services/whatsapp/pairingCodec.fp.ts (< 350 lines | AEG-042, AEG-043-P, AEG-046)

export type PairingMethod = 'code' | 'qr';

export interface PairingRequestInput {
  readonly simId: string;
  readonly phone?: string;
  readonly method?: string;
  readonly forceFreshPair?: boolean;
}

export interface NormalizedPairingRequest {
  readonly simId: string;
  readonly digits: string;
  readonly method: PairingMethod;
  readonly forceFreshPair: boolean;
}

export interface PairingErrorPayload {
  readonly status: number;
  readonly code: string;
  readonly message: string;
  readonly retryAfterSeconds?: number;
}

export class PairingRateLimitError extends Error {
  public readonly retryAfterSeconds: number;

  constructor(message: string, retryAfterSeconds = 60) {
    super(message);
    this.name = 'PairingRateLimitError';
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

/**
 * Strip non-digits from E.164 or local phone string (e.g. "+971503869886" -> "971503869886").
 */
export function normalizeE164Digits(rawPhone: string): string {
  return rawPhone.replace(/\D/g, '');
}

/**
 * Mask phone number for logs/UI (AEG-043-P privacy masking).
 */
export function maskPhoneNumber(rawPhone: string): string {
  const digits = normalizeE164Digits(rawPhone);
  if (digits.length < 6) return '***';
  return `+${digits.slice(0, 3)}***${digits.slice(-4)}`;
}

/**
 * Validate and normalize incoming pairing request payload.
 */
export function validatePairingPayload(
  input: PairingRequestInput
): { ok: true; value: NormalizedPairingRequest } | { ok: false; error: PairingErrorPayload } {
  const simId = String(input.simId ?? '').trim();
  if (!simId) {
    return {
      ok: false,
      error: { status: 400, code: 'MISSING_SIM_ID', message: 'simId is required' },
    };
  }

  const method: PairingMethod = input.method === 'qr' ? 'qr' : 'code';
  const digits = normalizeE164Digits(String(input.phone ?? ''));

  if (method === 'code' && (digits.length < 8 || digits.length > 15)) {
    return {
      ok: false,
      error: {
        status: 400,
        code: 'INVALID_PHONE_NUMBER',
        message: 'Valid E.164 phone number is required for 8-digit pairing code',
      },
    };
  }

  return {
    ok: true,
    value: {
      simId,
      digits,
      method,
      forceFreshPair: Boolean(input.forceFreshPair),
    },
  };
}

/**
 * Deterministic mapper for pairing/rate-limit/auth errors.
 */
export function mapPairingError(err: unknown): PairingErrorPayload {
  if (err instanceof PairingRateLimitError) {
    return {
      status: 429,
      code: 'PAIRING_RATE_LIMITED',
      message: err.message,
      retryAfterSeconds: err.retryAfterSeconds,
    };
  }

  const msg = err instanceof Error ? err.message : String(err ?? 'Pairing failed');
  if (/too many|rate.?limit|429/i.test(msg)) {
    return {
      status: 429,
      code: 'PAIRING_RATE_LIMITED',
      message: 'WhatsApp rate limit reached. Wait before retrying.',
      retryAfterSeconds: 60,
    };
  }

  if (/auth|unauthorized|401|403/i.test(msg)) {
    return {
      status: 401,
      code: 'PAIRING_AUTH_ERROR',
      message: msg,
    };
  }

  return {
    status: 500,
    code: 'PAIRING_HANDSHAKE_FAILED',
    message: msg,
  };
}
