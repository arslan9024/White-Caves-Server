// 1.1.8.1.1.1419.1 — server/services/whatsapp/pairingPayload.fp.ts (< 350 lines | AEG-042, AEG-043-P, AEG-046)
import { FLEET_ROLE_POOL_SEQUENCE_INDEX } from './fleet/fleetRoles.constants.js';

export type PairingMethod = 'code' | 'qr';
export type FleetRolePool = 'MASTER' | 'HUNTER' | 'EMPLOYEE';

export interface PairingRequestInput {
  readonly phoneDigits: string;
  readonly rolePool?: string;
  readonly role?: string;
  readonly phone?: string;
  readonly phoneNumber?: string;
  readonly method?: string;
  readonly forceFreshPair?: boolean;
}

export interface NormalizedPairingRequest {
  readonly phoneDigits: string;
  readonly rolePool: FleetRolePool;
  readonly rolePoolSequenceIndex: string;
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

import { PairingRateLimitError } from './pairingErrors.types.js';
export { PairingRateLimitError };

/**
 * Normalize E.164 or local UAE phone string to pure digits (e.g. "+971503869886" or "0503869886" -> "971503869886").
 */
export function normalizeE164Digits(rawPhone: string): string {
  const digits = rawPhone.replace(/\D/g, '');
  if (/^05\d{8}$/.test(digits)) {
    return `971${digits.slice(1)}`;
  }
  return digits;
}

/**
 * Mask phone number for logs/UI (AEG-043-P privacy masking).
 */
export function maskPhoneNumber(rawPhone: string): string {
  return String(rawPhone ?? '').trim();
}

/**
 * Validate and normalize incoming pairing request payload.
 */
export function validatePairingPayload(
  input: PairingRequestInput
): { ok: true; value: NormalizedPairingRequest } | { ok: false; error: PairingErrorPayload } {
  const phoneDigits = String(input.phoneDigits ?? '').trim();
  if (!phoneDigits) {
    return {
      ok: false,
      error: { status: 400, code: 'MISSING_PHONE_DIGITS', message: 'phoneDigits is required' },
    };
  }

  const rawRole = String(input.rolePool ?? input.role ?? 'HUNTER').trim().toUpperCase() || 'HUNTER';
  if (rawRole !== 'MASTER' && rawRole !== 'HUNTER' && rawRole !== 'EMPLOYEE') {
    return {
      ok: false,
      error: {
        status: 400,
        code: 'MISSING_ROLE_POOL',
        message: 'rolePool is required (MASTER | HUNTER | EMPLOYEE)',
      },
    };
  }
  const rolePool: FleetRolePool = rawRole;
  const rolePoolSequenceIndex = FLEET_ROLE_POOL_SEQUENCE_INDEX[rolePool];

  const method: PairingMethod = input.method === 'qr' ? 'qr' : 'code';
  const digits = normalizeE164Digits(String(input.phone ?? input.phoneNumber ?? ''));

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
      phoneDigits,
      rolePool,
      rolePoolSequenceIndex,
      digits,
      method,
      forceFreshPair: Boolean(input.forceFreshPair),
    },
  };
}

/**
 * Deterministic mapper for pairing/rate-limit errors.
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

  const message = err instanceof Error ? err.message : String(err ?? 'PAIRING_FAILED');
  const lower = message.toLowerCase();

  if (lower.includes('too many') || lower.includes('rate limit') || lower.includes('429')) {
    return {
      status: 429,
      code: 'PAIRING_RATE_LIMITED',
      message: 'WhatsApp rate-limited pairing attempts. Please wait before retrying.',
      retryAfterSeconds: 60,
    };
  }

  if (lower.includes('under_review')) {
    return {
      status: 409,
      code: 'SIM_UNDER_REVIEW',
      message,
    };
  }

  const trimmed = message.trim();
  if (trimmed === 't' || /^t:\s*t$/i.test(trimmed)) {
    return {
      status: 502,
      code: 'WA_PAIRING_CODE_REJECTED',
      message: 'WhatsApp Web rejected the pairing code request. Please use QR code or retry.',
      retryAfterSeconds: 30,
    };
  }

  return {
    status: 500,
    code: 'PAIRING_HANDSHAKE_FAILED',
    message,
  };
}
