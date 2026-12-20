// server/services/whatsapp/pairingHandshakeCodec.fp.ts (< 350 lines | AEG-042, AEG-043-P, AEG-046)
import { maskMsisdnAeg043p } from './fleet/fleetCanonicalIndex.fp.js';

export type PairingSessionStage =
  | 'CLEANING_AUTH'
  | 'LAUNCHING_BROWSER'
  | 'HANDSHAKE_INIT'
  | 'REQUESTING_CODE'
  | 'CODE_READY'
  | 'QR_FALLBACK'
  | 'AUTHENTICATED_SYNCING'
  | 'READY';

export interface PairingStageEvent {
  readonly simId: string;
  readonly stage: PairingSessionStage;
  readonly message: string;
  readonly maskedMsisdn?: string;
  readonly timestamp: string;
}

const STAGE_MESSAGES: Record<PairingSessionStage, string> = {
  CLEANING_AUTH: 'Cleaning stale session auth...',
  LAUNCHING_BROWSER: 'Launching headless browser...',
  HANDSHAKE_INIT: 'WhatsApp Web loaded, initializing handshake...',
  REQUESTING_CODE: 'Requesting 8-digit pairing code...',
  CODE_READY: 'Pairing code ready — enter on your phone.',
  QR_FALLBACK: 'Code rejected by WhatsApp Web — switched to QR fallback.',
  AUTHENTICATED_SYNCING: 'Authenticated — syncing session...',
  READY: 'WhatsApp session connected and ready.',
};

export function buildPairingStageEvent(
  simId: string,
  stage: PairingSessionStage,
  rawPhone?: string,
): PairingStageEvent {
  const maskedMsisdn = rawPhone ? maskMsisdnAeg043p(rawPhone) : undefined;
  return {
    simId,
    stage,
    message: STAGE_MESSAGES[stage],
    ...(maskedMsisdn ? { maskedMsisdn } : {}),
    timestamp: new Date().toISOString(),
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
      if (attempt < opts.maxAttempts && opts.retryDelayMs > 0) {
        await sleepMs(opts.retryDelayMs);
      }
    }
  }
  throw lastError;
}
