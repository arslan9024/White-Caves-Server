// server/services/whatsapp/pairingHandshake.service.ts (< 350 lines | AEG-042 & AEG-046)
import { EventEmitter } from 'node:events';
import { verifyAuthBackupSnapshot } from './recovery/authBackupVerifier.fp.js';
import { SessionTeardownService, type ActiveClientHandle } from './sessionTeardown.service.js';
import { toClientId } from './sessionIdCodec.fp.js';
import {
  mapPairingError,
  maskPhoneNumber,
  PairingRateLimitError,
  type PairingMethod,
} from './pairingPayload.fp.js';

export interface PairingHandshakeResult {
  readonly simId: string;
  readonly status: 'CODE_READY' | 'QR_READY' | 'READY' | 'ERROR';
  readonly method: PairingMethod;
  readonly code: string | null;
  readonly qr: string | null;
  readonly expiresAt: string | null;
}

interface PairingClientLike extends ActiveClientHandle, EventEmitter {
  initialize(): Promise<void>;
  requestPairingCode(phoneNumber: string): Promise<string>;
}

import {
  PAIRING_AUTH_TIMEOUT_MS,
  PAIRING_CODE_TTL_MS,
  PAIRING_HANDSHAKE_TIMEOUT_MS,
  PAIRING_PUPPETEER_ARGS,
  PAIRING_PUPPETEER_TIMEOUT_MS,
} from './pairingHandshake.constants.js';

export class PairingHandshakeService {
  private readonly activeClients = new Map<string, PairingClientLike>();
  private readonly cachedResults = new Map<string, PairingHandshakeResult>();
  private readonly teardownService: SessionTeardownService;

  constructor(private readonly authBaseDir = '.wwebjs_auth') {
    this.teardownService = new SessionTeardownService(authBaseDir);
  }

  public getCachedResult(simId: string): PairingHandshakeResult | null {
    return this.cachedResults.get(simId) ?? null;
  }

  public async startHandshake(params: {
    simId: string;
    digits: string;
    method: PairingMethod;
    forceFreshPair: boolean;
    emitSocket?: (event: string, payload: unknown) => void;
    onPairedReady?: (simId: string) => Promise<void> | void;
  }): Promise<PairingHandshakeResult> {
    const { simId, digits, method, forceFreshPair, emitSocket, onPairedReady } = params;
    const existing = this.activeClients.get(simId) ?? null;
    await this.teardownService.teardown(simId, existing, forceFreshPair);
    this.activeClients.delete(simId);

    const wwjs = await import('whatsapp-web.js');
    const { Client, LocalAuth } = (wwjs as unknown as { default?: typeof wwjs }).default ?? wwjs;

    const rawClientId = toClientId(simId);
    const clientId = /^[a-zA-Z0-9_-]+$/.test(rawClientId)
      ? rawClientId
      : digits.replace(/\D/g, '') || 'master';

    const client = new Client({
      authStrategy: new LocalAuth({ clientId, dataPath: this.authBaseDir }),
      authTimeoutMs: PAIRING_AUTH_TIMEOUT_MS,
      puppeteer: {
        headless: true,
        timeout: PAIRING_PUPPETEER_TIMEOUT_MS,
        args: [...PAIRING_PUPPETEER_ARGS],
      },
    }) as unknown as PairingClientLike;

    this.activeClients.set(simId, client);

    let handoffStarted = false;
    const onAuthenticatedOrReady = () => {
      if (handoffStarted) return;
      handoffStarted = true;
      verifyAuthBackupSnapshot(simId.startsWith('session-') ? simId : `session-${simId}`);
      const readyPayload: PairingHandshakeResult = {
        simId,
        status: 'READY',
        method,
        code: null,
        qr: null,
        expiresAt: null,
      };
      this.cachedResults.set(simId, readyPayload);
      emitSocket?.('whatsapp:fleet:pairing', readyPayload);

      // Release temporary Chromium LocalAuth lock before handing off to lindaMultiSimPool
      void this.teardownService
        .teardown(simId, client, false)
        .catch(() => undefined)
        .finally(() => {
          if (this.activeClients.get(simId) === client) {
            this.activeClients.delete(simId);
          }
          if (onPairedReady) {
            void Promise.resolve(onPairedReady(simId)).catch(() => undefined);
          }
        });
    };

    client.on('authenticated', onAuthenticatedOrReady);
    client.on('ready', onAuthenticatedOrReady);

    try {
      const result = await this.awaitBarrierAndPair(client, simId, digits, method, emitSocket);
      this.cachedResults.set(simId, result);
      emitSocket?.('whatsapp:fleet:pairing', result);
      return result;
    } catch (err) {
      await this.teardownService.teardown(simId, client, false).catch(() => undefined);
      this.activeClients.delete(simId);
      const mapped = mapPairingError(err);
      if (mapped.status === 429) {
        throw new PairingRateLimitError(mapped.message, mapped.retryAfterSeconds ?? 60);
      }
      throw err;
    }
  }

  private awaitBarrierAndPair(
    client: PairingClientLike,
    simId: string,
    digits: string,
    method: PairingMethod,
    emitSocket?: (event: string, payload: unknown) => void
  ): Promise<PairingHandshakeResult> {
    return new Promise((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          reject(new Error(`Pairing handshake timed out for ${simId} (${maskPhoneNumber(digits)})`));
        }
      }, PAIRING_HANDSHAKE_TIMEOUT_MS);

      const finish = (res: PairingHandshakeResult) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(res);
      };

      const fail = (err: unknown) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(err);
      };

      // Wait for qr-ready barrier before calling requestPairingCode so WhatsApp Web's auth store is ready
      client.once('qr', async (qr: string) => {
        if (method === 'qr') {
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
          const code = await client.requestPairingCode(digits);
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
          fail(err);
        }
      });

      client.once('ready', () => {
        finish({
          simId,
          status: 'READY',
          method,
          code: null,
          qr: null,
          expiresAt: null,
        });
      });

      client.once('auth_failure', (msg: string) => fail(new Error(msg || 'AUTH_FAILURE')));
      client.initialize().catch(fail);
    });
  }
}

export const pairingHandshakeService = new PairingHandshakeService();
