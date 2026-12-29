// server/services/whatsapp/pairingHandshake.types.ts (< 350 lines | AEG-042, AEG-043-P)
import { maskMsisdnAeg043p } from './fleet/fleetCanonicalIndex.fp.js';
import type { PairingMethod } from './pairingPayload.fp.js';

export const PAIRING_SINGLE_ATTEMPT_POLICY = {
  maxAttempts: 1,
  maxReconnectAttempts: 0,
  autoRestart: false,
} as const;

export class SimUnderReviewError extends Error {
  public readonly statusCode = 409;
  public readonly code = 'SIM_UNDER_REVIEW';

  constructor(phoneIdentifier: string) {
    super(`SIM ${maskMsisdnAeg043p(phoneIdentifier)} is UNDER_REVIEW and read-only (SIM_UNDER_REVIEW)`);
    this.name = 'SimUnderReviewError';
  }
}

export interface PairingHandshakeResult {
  readonly phoneDigits: string;
  readonly status: 'CODE_READY' | 'QR_READY' | 'QR_FALLBACK' | 'READY' | 'ERROR';
  readonly method: PairingMethod;
  readonly code: string | null;
  readonly qr: string | null;
  readonly expiresAt: string | null;
  readonly error?: string;
}
