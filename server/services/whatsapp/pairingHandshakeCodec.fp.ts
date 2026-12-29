// server/services/whatsapp/pairingHandshakeCodec.fp.ts (< 350 lines | AEG-042, AEG-043-P, AEG-046)
import { maskMsisdnAeg043p } from './fleet/fleetCanonicalIndex.fp.js';
import {
  buildFleetLifecycleEvent,
  mapPairingStageToFleetState,
  type FleetLifecycleEvent,
  type FleetLifecycleState,
} from './fleetLifecycleCodec.fp.js';

export {
  buildFleetLifecycleEvent,
  mapPairingStageToFleetState,
  type FleetLifecycleEvent,
  type FleetLifecycleState,
};

export type PairingSessionStage =
  | 'CLEANING_LOCKS'
  | 'CLEANING_AUTH'
  | 'LAUNCHING_BROWSER'
  | 'LOADING_WA_WEB'
  | 'HANDSHAKE_INIT'
  | 'REQUESTING_CODE'
  | 'QR_READY'
  | 'CODE_READY'
  | 'QR_FALLBACK'
  | 'AUTHENTICATED_SYNCING'
  | 'CONNECTED'
  | 'READY'
  | 'ERROR';

export interface PairingStageEvent {
  readonly phoneDigits: string;
  readonly sessionId?: string;
  readonly stage: PairingSessionStage;
  readonly progressPct: number;
  readonly message: string;
  readonly maskedMsisdn?: string;
  readonly qrDataUrl?: string | null;
  readonly pairingCode?: string | null;
  readonly retryAfterSeconds?: number | null;
  readonly error?: string | null;
  readonly errorCode?: string | null;
  readonly fallbackToQr?: boolean;
  readonly timestamp: string;
}

const STAGE_MESSAGES: Record<PairingSessionStage, string> = {
  CLEANING_LOCKS: 'Cleaning stale Chromium session locks...',
  CLEANING_AUTH: 'Cleaning stale session auth...',
  LAUNCHING_BROWSER: 'Launching headless browser...',
  LOADING_WA_WEB: 'Loading WhatsApp Web...',
  HANDSHAKE_INIT: 'WhatsApp Web loaded, initializing handshake...',
  REQUESTING_CODE: 'Requesting 8-digit pairing code...',
  QR_READY: 'QR code ready — scan with WhatsApp.',
  CODE_READY: 'Pairing code ready — enter on your phone.',
  QR_FALLBACK: 'Code rejected by WhatsApp Web — switched to QR fallback.',
  AUTHENTICATED_SYNCING: 'Authenticated — syncing session...',
  CONNECTED: 'WhatsApp session connected.',
  READY: 'WhatsApp session connected and ready.',
  ERROR: 'WhatsApp pairing failed.',
};

const STAGE_PROGRESS: Record<PairingSessionStage, number> = {
  CLEANING_LOCKS: 15,
  CLEANING_AUTH: 15,
  LAUNCHING_BROWSER: 30,
  LOADING_WA_WEB: 50,
  HANDSHAKE_INIT: 60,
  REQUESTING_CODE: 70,
  QR_READY: 85,
  CODE_READY: 85,
  QR_FALLBACK: 85,
  AUTHENTICATED_SYNCING: 92,
  CONNECTED: 100,
  READY: 100,
  ERROR: 0,
};

export interface BuildPairingStageOptions {
  readonly sessionId?: string;
  readonly qrDataUrl?: string | null;
  readonly pairingCode?: string | null;
  readonly retryAfterSeconds?: number | null;
  readonly error?: string | null;
  readonly errorCode?: string | null;
  readonly fallbackToQr?: boolean;
  readonly message?: string;
}

export function buildPairingStageEvent(
  phoneDigits: string,
  stage: PairingSessionStage,
  rawPhone?: string,
  timestamp: string = '',
  opts?: BuildPairingStageOptions,
): PairingStageEvent {
  const maskedMsisdn = rawPhone ? maskMsisdnAeg043p(rawPhone) : undefined;
  return {
    phoneDigits,
    ...(opts?.sessionId ? { sessionId: opts.sessionId } : {}),
    stage,
    progressPct: STAGE_PROGRESS[stage],
    message: opts?.message ?? STAGE_MESSAGES[stage],
    ...(maskedMsisdn ? { maskedMsisdn } : {}),
    ...(opts?.qrDataUrl !== undefined ? { qrDataUrl: opts.qrDataUrl } : {}),
    ...(opts?.pairingCode !== undefined ? { pairingCode: opts.pairingCode } : {}),
    ...(opts?.retryAfterSeconds !== undefined ? { retryAfterSeconds: opts.retryAfterSeconds } : {}),
    ...(opts?.error !== undefined ? { error: opts.error } : {}),
    ...(opts?.errorCode !== undefined ? { errorCode: opts.errorCode } : {}),
    ...(opts?.fallbackToQr !== undefined ? { fallbackToQr: opts.fallbackToQr } : {}),
    timestamp,
  };
}

/**
 * Detects minified `t: t` / `t` errors thrown by whatsapp-web.js `Client.requestPairingCode`
 * when WA Web's internal PairingCodeLinkUtils is not yet hydrated or rejects the request.
 */
export function isMinifiedPairingRejectionError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err ?? '')).trim();
  return msg === 't' || msg === 't: t' || /^t:\s*t$/i.test(msg);
}

export function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function sanitizePairingPhoneDigits(raw: string): string {
  return String(raw ?? '').replace(/\D+/g, '');
}

export function isPairingRateLimitOrContextError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err ?? '')).toLowerCase();
  return (
    msg.includes('429') ||
    msg.includes('rate') ||
    msg.includes('too many') ||
    msg.includes('execution context was destroyed') ||
    msg.includes('timed out')
  );
}

export function withPairingTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  label: string,
): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error(`${label} timed out after ${Math.round(timeoutMs / 1000)}s`)), timeoutMs),
    ),
  ]);
}

export async function requestPairingCodeWithRetry(
  requestFn: (digits: string) => Promise<string>,
  digits: string,
  opts: { hydrationDelayMs: number; retryDelayMs: number; maxAttempts: number },
): Promise<string> {
  if (opts.hydrationDelayMs > 0) {
    await sleepMs(opts.hydrationDelayMs);
  }
  let lastError: unknown;
  for (let attempt = 1; attempt <= opts.maxAttempts; attempt += 1) {
    try {
      return await requestFn(digits);
    } catch (err) {
      lastError = err;
      // TURING-HARDWARE-FAILFAST-020: fail-fast on vendor rate-limit or fatal rejection
      if (isPairingRateLimitOrContextError(err) || isMinifiedPairingRejectionError(err)) {
        throw err;
      }
      if (attempt < opts.maxAttempts && opts.retryDelayMs > 0) {
        await sleepMs(opts.retryDelayMs);
      }
    }
  }
  throw lastError;
}
