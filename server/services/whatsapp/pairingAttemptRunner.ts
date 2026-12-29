// server/services/whatsapp/pairingAttemptRunner.ts (< 350 lines | AEG-042, AEG-046)
import type { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';
import { maskMsisdnAeg043p } from './fleet/fleetCanonicalIndex.fp.js';
import { SOFT_RELOAD_RETRY_DELAY_MS } from './pairingAttemptRunner.constants.js';
import type { PairingMethod } from './pairingPayload.fp.js';
import {
  PAIRING_BROWSER_LAUNCH_TIMEOUT_MS,
  PAIRING_CODE_GEN_TIMEOUT_MS,
  PAIRING_CODE_MAX_ATTEMPTS,
  PAIRING_CODE_RETRY_DELAY_MS,
  PAIRING_CODE_TTL_MS,
  PAIRING_HYDRATION_DELAY_MS,
  PAIRING_WA_WEB_LOAD_TIMEOUT_MS,
} from './pairingHandshake.constants.js';
import {
  isMinifiedPairingRejectionError,
  isPairingRateLimitOrContextError,
  requestPairingCodeWithRetry,
  sanitizePairingPhoneDigits,
  withPairingTimeout,
  type BuildPairingStageOptions,
  type PairingSessionStage,
} from './pairingHandshakeCodec.fp.js';
import type { PairingHandshakeResult } from './pairingHandshake.service.js';

export interface PairingAttemptClientLike extends EventEmitter {
  initialize(): Promise<void>;
  requestPairingCode(phoneNumber: string): Promise<string>;
  destroy?: () => Promise<void>;
}

const activePairingPromises = new Map<string, Promise<unknown>>();
const activePairingClients = new Map<string, PairingAttemptClientLike>();

export async function waitForActivePairing(phoneDigits: string): Promise<void> {
  const active = activePairingPromises.get(phoneDigits);
  if (active) {
    await active.catch(() => undefined);
  }
}

export async function waitForAnyActivePairing(): Promise<void> {
  while (activePairingPromises.size > 0) {
    await Promise.allSettled(Array.from(activePairingPromises.values()));
  }
}

export function runSingleAttemptPair(params: {
  client: PairingAttemptClientLike;
  phoneDigits: string;
  digits: string;
  method: PairingMethod;
  emitSocket?: (event: string, payload: unknown) => void;
  emitStage: (
    phoneDigits: string,
    stage: PairingSessionStage,
    digits: string,
    emitSocket?: (event: string, payload: unknown) => void,
    opts?: BuildPairingStageOptions,
  ) => void;
}): Promise<PairingHandshakeResult> {
  const { client, phoneDigits, digits, method, emitSocket, emitStage } = params;
  const maskedLogId = maskMsisdnAeg043p(digits || phoneDigits);
  const prevClient = activePairingClients.get(phoneDigits);
  if (prevClient) {
    void prevClient.destroy?.().catch(() => undefined);
    activePairingClients.delete(phoneDigits);
  }
  activePairingClients.set(phoneDigits, client);

  let softReloadTimer: ReturnType<typeof setTimeout> | undefined;
  const attemptPromise = new Promise<PairingHandshakeResult>((resolve, reject) => {
    let settled = false;
    let qrSeen = false;
    let stageTimer: ReturnType<typeof setTimeout> | null = setTimeout(() => {
      if (!settled) {
        settled = true;
        void client.destroy?.().catch(() => undefined);
        reject(new Error(`Browser launch timed out after ${PAIRING_BROWSER_LAUNCH_TIMEOUT_MS / 1000}s for ${maskedLogId}`));
      }
    }, PAIRING_BROWSER_LAUNCH_TIMEOUT_MS);

    const resetStageTimer = (ms: number, label: string) => {
      if (stageTimer) clearTimeout(stageTimer);
      stageTimer = setTimeout(() => {
        if (!settled) {
          settled = true;
          void client.destroy?.().catch(() => undefined);
          if (label === 'WhatsApp Web DOM load') {
            // Self-heal: clear incomplete LocalAuth profile so next pairing attempt starts clean
            void Promise.allSettled([
              fs.rm(path.resolve(process.cwd(), '.wwebjs_auth', `session-${phoneDigits}`), {
                recursive: true,
                force: true,
              }),
              fs.rm(path.resolve(process.cwd(), `.linda-sessions-${phoneDigits}`), {
                recursive: true,
                force: true,
              }),
            ]);
          }
          reject(new Error(`${label} timed out after ${ms / 1000}s for ${maskedLogId}`));
        }
      }, ms);
    };

    const finish = (res: PairingHandshakeResult) => {
      if (settled) return;
      settled = true;
      if (stageTimer) clearTimeout(stageTimer);
      resolve(res);
    };

    const fail = (err: unknown) => {
      if (settled) return;
      settled = true;
      if (stageTimer) clearTimeout(stageTimer);
      reject(err);
    };

    emitStage(phoneDigits, 'LOADING_WA_WEB', digits, emitSocket);
    resetStageTimer(PAIRING_WA_WEB_LOAD_TIMEOUT_MS, 'WhatsApp Web DOM load');

    client.once('qr', async (qr: string) => {
      qrSeen = true;
      if (method === 'qr') {
        emitStage(phoneDigits, 'QR_READY', digits, emitSocket, { qrDataUrl: qr });
        finish({
          phoneDigits,
          status: 'QR_READY',
          method: 'qr',
          code: null,
          qr,
          expiresAt: new Date(Date.now() + PAIRING_CODE_TTL_MS).toISOString(),
        });
        return;
      }
      try {
        const cleanDigits = sanitizePairingPhoneDigits(digits);
        emitStage(phoneDigits, 'REQUESTING_CODE', cleanDigits, emitSocket);
        resetStageTimer(PAIRING_CODE_GEN_TIMEOUT_MS, 'Pairing code generation');
        const code = await withPairingTimeout(
          requestPairingCodeWithRetry(
            (d) => client.requestPairingCode(d),
            cleanDigits,
            {
              hydrationDelayMs: PAIRING_HYDRATION_DELAY_MS,
              retryDelayMs: PAIRING_CODE_RETRY_DELAY_MS,
              maxAttempts: PAIRING_CODE_MAX_ATTEMPTS,
            },
          ),
          PAIRING_CODE_GEN_TIMEOUT_MS,
          'Pairing code generation',
        );
        const expiresAt = new Date(Date.now() + PAIRING_CODE_TTL_MS).toISOString();
        emitStage(phoneDigits, 'CODE_READY', cleanDigits, emitSocket, { pairingCode: code });
        emitSocket?.('whatsapp:pairing:code', {
          phoneDigits,
          code,
          maskedPhone: maskMsisdnAeg043p(cleanDigits),
          expiresAt,
        });
        const payload: PairingHandshakeResult = {
          phoneDigits,
          status: 'CODE_READY',
          method: 'code',
          code,
          qr: null,
          expiresAt,
        };
        emitSocket?.('whatsapp:fleet:pairing', payload);
        finish(payload);
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : String(err ?? 'PAIRING_CODE_FAILED');
        const isRecoverable = isMinifiedPairingRejectionError(err) || isPairingRateLimitOrContextError(err);
        if (isRecoverable && qr) {
          emitStage(phoneDigits, 'ERROR', digits, emitSocket, {
            error: errMsg,
            errorCode: errMsg.toLowerCase().includes('429') ? 'RATE_LIMIT_429' : 'PAIRING_CODE_TIMEOUT',
            retryAfterSeconds: 60,
            fallbackToQr: true,
          });
          emitStage(phoneDigits, 'QR_READY', digits, emitSocket, { qrDataUrl: qr, fallbackToQr: true });
          const fallbackPayload: PairingHandshakeResult = {
            phoneDigits,
            status: 'QR_FALLBACK',
            method: 'qr',
            code: null,
            qr,
            expiresAt: new Date(Date.now() + PAIRING_CODE_TTL_MS).toISOString(),
          };
          emitSocket?.('whatsapp:fleet:pairing', fallbackPayload);
          finish(fallbackPayload);
          return;
        }
        fail(err);
      }
    });

    client.on('loading_screen', (percent: unknown, message: unknown) => {
      console.info(`[pairingAttemptRunner:${maskedLogId}] loading_screen`, { percent, message });
      const numericPct = typeof percent === 'number' && Number.isFinite(percent)
        ? Math.max(0, Math.min(100, percent))
        : 0;
      const detail = typeof message === 'string' && message.trim()
        ? `Loading WhatsApp Web (${numericPct}% — ${message.trim()})...`
        : `Loading WhatsApp Web (${numericPct}%)...`;
      emitStage(phoneDigits, 'LOADING_WA_WEB', digits, emitSocket, {
        message: detail,
      });
    });
    client.on('change_state', (state: unknown) => {
      console.info(`[pairingAttemptRunner:${maskedLogId}] change_state`, { state });
    });
    client.once('authenticated', () => {
      console.info(`[pairingAttemptRunner:${maskedLogId}] authenticated`);
    });
    client.once('ready', () => {
      finish({ phoneDigits, status: 'READY', method, code: null, qr: null, expiresAt: null });
    });
    client.once('disconnected', (reason: string) => {
      if (!qrSeen) fail(new Error(reason || 'DISCONNECTED_BEFORE_QR'));
    });
    client.once('auth_failure', (msg: string) => fail(new Error(msg || 'AUTH_FAILURE')));
    let frameDetachRetried = false;
    softReloadTimer = setTimeout(() => {
      if (!qrSeen && !settled) {
        console.warn(`[pairingAttemptRunner:${maskedLogId}] WhatsApp Web DOM load stalled at 45s; triggering soft page reload`);
        void (client as unknown as { pupPage?: { reload?: (opts?: { waitUntil?: string }) => Promise<unknown> } }).pupPage
          ?.reload?.({ waitUntil: 'domcontentloaded' })
          .catch(() => undefined);
      }
    }, 45_000);
    const startInitialize = (): void => {
      client.initialize().catch((err: unknown) => {
        const msg = err instanceof Error ? err.message : String(err ?? '');
        const isFrameDetach =
          !qrSeen &&
          !frameDetachRetried &&
          /frame got detached|execution context was destroyed|target closed/i.test(msg);
        if (isFrameDetach) {
          frameDetachRetried = true;
          console.warn(`[pairingAttemptRunner:${maskedLogId}] Transient frame detach during initialize; retrying once in 1500ms`);
          setTimeout(startInitialize, SOFT_RELOAD_RETRY_DELAY_MS);
          return;
        }
        fail(err);
      });
    };
    startInitialize();
  });
  activePairingPromises.set(phoneDigits, attemptPromise);
  attemptPromise.finally(() => {
    clearTimeout(softReloadTimer);
    if (activePairingPromises.get(phoneDigits) === attemptPromise) {
      activePairingPromises.delete(phoneDigits);
    }
    if (activePairingClients.get(phoneDigits) === client) {
      activePairingClients.delete(phoneDigits);
    }
  });
  return attemptPromise;
}
