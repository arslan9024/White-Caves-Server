// server/services/whatsapp/pairingAttemptRunner.ts (< 350 lines | AEG-042, AEG-046)
import type { EventEmitter } from 'node:events';
import { maskMsisdnAeg043p } from './fleet/fleetCanonicalIndex.fp.js';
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
  requestPairingCodeWithRetry,
  type BuildPairingStageOptions,
  type PairingSessionStage,
} from './pairingHandshakeCodec.fp.js';
import type { PairingHandshakeResult } from './pairingHandshake.service.js';

export interface PairingAttemptClientLike extends EventEmitter {
  initialize(): Promise<void>;
  requestPairingCode(phoneNumber: string): Promise<string>;
}

export function runSingleAttemptPair(params: {
  client: PairingAttemptClientLike;
  simId: string;
  digits: string;
  method: PairingMethod;
  emitSocket?: (event: string, payload: unknown) => void;
  emitStage: (
    simId: string,
    stage: PairingSessionStage,
    digits: string,
    emitSocket?: (event: string, payload: unknown) => void,
    opts?: BuildPairingStageOptions,
  ) => void;
}): Promise<PairingHandshakeResult> {
  const { client, simId, digits, method, emitSocket, emitStage } = params;
  return new Promise((resolve, reject) => {
    let settled = false;
    let qrSeen = false;
    let stageTimer: ReturnType<typeof setTimeout> | null = setTimeout(() => {
      if (!settled) {
        settled = true;
        reject(new Error(`Browser launch timed out after ${PAIRING_BROWSER_LAUNCH_TIMEOUT_MS / 1000}s for ${simId}`));
      }
    }, PAIRING_BROWSER_LAUNCH_TIMEOUT_MS);

    const resetStageTimer = (ms: number, label: string) => {
      if (stageTimer) clearTimeout(stageTimer);
      stageTimer = setTimeout(() => {
        if (!settled) {
          settled = true;
          reject(new Error(`${label} timed out after ${ms / 1000}s for ${simId} (${maskMsisdnAeg043p(digits)})`));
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

    emitStage(simId, 'LOADING_WA_WEB', digits, emitSocket);
    resetStageTimer(PAIRING_WA_WEB_LOAD_TIMEOUT_MS, 'WhatsApp Web DOM load');

    client.once('qr', async (qr: string) => {
      qrSeen = true;
      if (method === 'qr') {
        emitStage(simId, 'QR_READY', digits, emitSocket, { qrDataUrl: qr });
        finish({
          simId,
          status: 'QR_READY',
          method: 'qr',
          code: null,
          qr,
          expiresAt: new Date(Date.now() + PAIRING_CODE_TTL_MS).toISOString(),
        });
        return;
      }
      try {
        emitStage(simId, 'REQUESTING_CODE', digits, emitSocket);
        resetStageTimer(PAIRING_CODE_GEN_TIMEOUT_MS, 'Pairing code generation');
        const code = await requestPairingCodeWithRetry(
          (d) => client.requestPairingCode(d),
          digits,
          {
            hydrationDelayMs: PAIRING_HYDRATION_DELAY_MS,
            retryDelayMs: PAIRING_CODE_RETRY_DELAY_MS,
            maxAttempts: PAIRING_CODE_MAX_ATTEMPTS,
          },
        );
        emitStage(simId, 'CODE_READY', digits, emitSocket, { pairingCode: code });
        const payload: PairingHandshakeResult = {
          simId,
          status: 'CODE_READY',
          method: 'code',
          code,
          qr: null,
          expiresAt: new Date(Date.now() + PAIRING_CODE_TTL_MS).toISOString(),
        };
        emitSocket?.('whatsapp:fleet:pairing', payload);
        finish(payload);
      } catch (err) {
        if (isMinifiedPairingRejectionError(err) && qr) {
          emitStage(simId, 'QR_READY', digits, emitSocket, { qrDataUrl: qr });
          const fallbackPayload: PairingHandshakeResult = {
            simId,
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

    client.once('ready', () => {
      finish({ simId, status: 'READY', method, code: null, qr: null, expiresAt: null });
    });
    client.once('disconnected', (reason: string) => {
      if (!qrSeen) fail(new Error(reason || 'DISCONNECTED_BEFORE_QR'));
    });
    client.once('auth_failure', (msg: string) => fail(new Error(msg || 'AUTH_FAILURE')));
    client.initialize().catch(fail);
  });
}
