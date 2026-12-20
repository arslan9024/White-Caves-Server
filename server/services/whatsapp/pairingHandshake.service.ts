// server/services/whatsapp/pairingHandshake.service.ts (< 350 lines | AEG-042, AEG-046, TURING-HARDWARE-FAILFAST-020)
import { EventEmitter } from 'node:events';
import { SessionTeardownService, type ActiveClientHandle } from './sessionTeardown.service.js';
import {
  formatCanonicalSimId,
  isDoublePrefixedSessionId,
  isReservedSovereignMasterDigits,
  isReservedUnderReviewDigits,
  maskMsisdnAeg043p,
  parseCanonicalSimIndex,
  toCanonicalLocalAuthClientId,
} from './fleet/fleetCanonicalIndex.fp.js';
import {
  CANONICAL_AUTH_ROOT_DIR,
  CANONICAL_BACKUPS_ROOT_DIR,
  MASTER_ALIASES_LOWER,
  SOVEREIGN_MASTER_SIM_INDEX,
} from './fleet/fleetRoles.constants.js';
import { fleetRolePolicyService } from './fleet/fleetRolePolicy.service.js';
import { cleanScopedSessionLocks } from './chromiumLockHygiene.fp.js';
import { isSimUnderReview } from './fleet/fleetTelemetryPayload.fp.js';
import { persistCanonicalReadySnapshot } from './engine/pairingReadyBackup.js';
import {
  mapPairingError,
  PairingRateLimitError,
  type PairingMethod,
} from './pairingPayload.fp.js';
import {
  PAIRING_AUTH_TIMEOUT_MS,
  PAIRING_CODE_MAX_ATTEMPTS,
  PAIRING_CODE_RETRY_DELAY_MS,
  PAIRING_CODE_TTL_MS,
  PAIRING_HANDSHAKE_TIMEOUT_MS,
  PAIRING_HYDRATION_DELAY_MS,
  PAIRING_PUPPETEER_ARGS,
  PAIRING_PUPPETEER_TIMEOUT_MS,
} from './pairingHandshake.constants.js';
import {
  buildPairingStageEvent,
  isMinifiedPairingRejectionError,
  requestPairingCodeWithRetry,
  type PairingSessionStage,
  type PairingStageEvent,
} from './pairingHandshakeCodec.fp.js';

export const PAIRING_SINGLE_ATTEMPT_POLICY = {
  maxAttempts: 1,
  maxReconnectAttempts: 0,
  autoRestart: false,
} as const;

export class SimUnderReviewError extends Error {
  public readonly statusCode = 409;
  public readonly code = 'SIM_UNDER_REVIEW';

  constructor(simIdentifier: string) {
    super(`SIM ${maskMsisdnAeg043p(simIdentifier)} is UNDER_REVIEW and read-only (SIM_UNDER_REVIEW)`);
    this.name = 'SimUnderReviewError';
  }
}

export interface PairingHandshakeResult {
  readonly simId: string;
  readonly status: 'CODE_READY' | 'QR_READY' | 'QR_FALLBACK' | 'READY' | 'ERROR';
  readonly method: PairingMethod;
  readonly code: string | null;
  readonly qr: string | null;
  readonly expiresAt: string | null;
  readonly error?: string;
}

interface PairingClientLike extends ActiveClientHandle, EventEmitter {
  initialize(): Promise<void>;
  requestPairingCode(phoneNumber: string): Promise<string>;
}

export class PairingHandshakeService {
  private readonly activeClients = new Map<string, PairingClientLike>();
  private readonly cachedResults = new Map<string, PairingHandshakeResult>();
  private readonly stageCache = new Map<string, PairingStageEvent>();
  private readonly teardownService: SessionTeardownService;

  constructor(
    private readonly authBaseDir = CANONICAL_AUTH_ROOT_DIR,
    private readonly backupsBaseDir = CANONICAL_BACKUPS_ROOT_DIR,
  ) {
    this.teardownService = new SessionTeardownService(authBaseDir);
  }

  public getCachedResult(simId: string): PairingHandshakeResult | null {
    return this.cachedResults.get(simId) ?? null;
  }

  public getPairingStatus(simId: string): {
    result: PairingHandshakeResult | null;
    stage: PairingStageEvent | null;
  } {
    return {
      result: this.cachedResults.get(simId) ?? null,
      stage: this.stageCache.get(simId) ?? null,
    };
  }

  private emitStage(
    simId: string,
    stage: PairingSessionStage,
    digits: string,
    emitSocket?: (event: string, payload: unknown) => void,
  ): void {
    const evt = buildPairingStageEvent(simId, stage, digits);
    this.stageCache.set(simId, evt);
    emitSocket?.('whatsapp:session:stage', evt);
  }

  private async resolveCanonicalPairingSim(
    simId: string,
    digits: string,
  ): Promise<{ simIndex: number; canonicalSimId: string }> {
    const trimmed = String(simId ?? '').trim();
    if (isDoublePrefixedSessionId(trimmed)) {
      toCanonicalLocalAuthClientId(trimmed);
    }

    const directIndex = parseCanonicalSimIndex(trimmed);
    if (directIndex !== null) {
      return { simIndex: directIndex, canonicalSimId: formatCanonicalSimId(directIndex) };
    }

    const bySimPolicy = await fleetRolePolicyService.getPolicyBySim(trimmed);
    if (bySimPolicy) {
      return { simIndex: bySimPolicy.simIndex, canonicalSimId: bySimPolicy.simId };
    }

    if (digits) {
      const byDigitsPolicy = await fleetRolePolicyService.getPolicyBySim(digits);
      if (byDigitsPolicy) {
        return { simIndex: byDigitsPolicy.simIndex, canonicalSimId: byDigitsPolicy.simId };
      }
    }

    if (isReservedSovereignMasterDigits(digits) || MASTER_ALIASES_LOWER.has(trimmed.toLowerCase())) {
      return {
        simIndex: SOVEREIGN_MASTER_SIM_INDEX,
        canonicalSimId: formatCanonicalSimId(SOVEREIGN_MASTER_SIM_INDEX),
      };
    }

    if (digits.length >= 7) {
      const roles = await fleetRolePolicyService.listSimRoles();
      const maxIndex = roles.reduce((max, r) => (r.simIndex > max ? r.simIndex : max), 0);
      const nextIndex = Math.max(1, maxIndex + 1);
      return { simIndex: nextIndex, canonicalSimId: formatCanonicalSimId(nextIndex) };
    }

    const validatedClientId = toCanonicalLocalAuthClientId(trimmed);
    const parsed = parseCanonicalSimIndex(validatedClientId) ?? 1;
    return { simIndex: parsed, canonicalSimId: validatedClientId };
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

    // TURING-HARDWARE-FAILFAST-020: Enforce UNDER_REVIEW isolation inside startHandshake
    const policyUnderReview =
      (await fleetRolePolicyService.isSimUnderReview(simId)) ||
      (digits ? await fleetRolePolicyService.isSimUnderReview(digits) : false);
    if (
      policyUnderReview ||
      isReservedUnderReviewDigits(simId) ||
      isReservedUnderReviewDigits(digits) ||
      isSimUnderReview(simId) ||
      isSimUnderReview(digits)
    ) {
      throw new SimUnderReviewError(digits || simId);
    }

    const { simIndex, canonicalSimId } = await this.resolveCanonicalPairingSim(simId, digits);
    this.emitStage(canonicalSimId, 'CLEANING_AUTH', digits, emitSocket);
    const existing = this.activeClients.get(canonicalSimId) ?? this.activeClients.get(simId) ?? null;
    await this.teardownService.teardown(canonicalSimId, existing, forceFreshPair);
    await cleanScopedSessionLocks(this.authBaseDir, canonicalSimId).catch(() => undefined);
    this.activeClients.delete(canonicalSimId);
    this.activeClients.delete(simId);
    this.emitStage(canonicalSimId, 'LAUNCHING_BROWSER', digits, emitSocket);

    const wwjs = await import('whatsapp-web.js');
    const { Client, LocalAuth } = (wwjs as unknown as { default?: typeof wwjs }).default ?? wwjs;

    const clientOptions = {
      authStrategy: new LocalAuth({ clientId: canonicalSimId, dataPath: this.authBaseDir }),
      authTimeoutMs: PAIRING_AUTH_TIMEOUT_MS,
      maxReconnectAttempts: PAIRING_SINGLE_ATTEMPT_POLICY.maxReconnectAttempts,
      autoRestart: PAIRING_SINGLE_ATTEMPT_POLICY.autoRestart,
      puppeteer: {
        headless: true,
        timeout: PAIRING_PUPPETEER_TIMEOUT_MS,
        args: [...PAIRING_PUPPETEER_ARGS],
      },
    };
    const client = new Client(clientOptions as ConstructorParameters<typeof Client>[0]) as unknown as PairingClientLike;
    this.activeClients.set(canonicalSimId, client);

    let handoffStarted = false;
    const onAuthenticatedOrReady = () => {
      if (handoffStarted) return;
      handoffStarted = true;

      this.emitStage(canonicalSimId, 'READY', digits, emitSocket);
      const readyPayload: PairingHandshakeResult = {
        simId: canonicalSimId,
        status: 'READY',
        method,
        code: null,
        qr: null,
        expiresAt: null,
      };
      this.cachedResults.set(canonicalSimId, readyPayload);
      this.cachedResults.set(simId, readyPayload);
      emitSocket?.('whatsapp:fleet:pairing', readyPayload);

      // Release temporary Chromium LocalAuth lock, create .tar.gz + .sha256, and register policy
      void this.teardownService
        .teardown(canonicalSimId, client, false)
        .catch(() => undefined)
        .finally(async () => {
          if (this.activeClients.get(canonicalSimId) === client) {
            this.activeClients.delete(canonicalSimId);
          }
          await fleetRolePolicyService
            .registerPairedSim({ simIndex, rawPhone: digits })
            .catch(() => undefined);
          persistCanonicalReadySnapshot(canonicalSimId, this.authBaseDir, this.backupsBaseDir);
          if (onPairedReady) {
            await Promise.resolve(onPairedReady(canonicalSimId)).catch(() => undefined);
          }
        });
    };

    client.on('authenticated', () => {
      this.emitStage(canonicalSimId, 'AUTHENTICATED_SYNCING', digits, emitSocket);
      onAuthenticatedOrReady();
    });
    client.on('ready', onAuthenticatedOrReady);

    try {
      const result = await this.awaitSingleAttemptPair(
        client,
        canonicalSimId,
        digits,
        method,
        emitSocket,
      );
      this.cachedResults.set(canonicalSimId, result);
      this.cachedResults.set(simId, result);
      emitSocket?.('whatsapp:fleet:pairing', result);
      return result;
    } catch (err) {
      await this.teardownService.teardown(canonicalSimId, client, false).catch(() => undefined);
      this.activeClients.delete(canonicalSimId);
      const mapped = mapPairingError(err);
      const errorPayload: PairingHandshakeResult = {
        simId: canonicalSimId,
        status: 'ERROR',
        method,
        code: null,
        qr: null,
        expiresAt: null,
        error: mapped.message,
      };
      this.cachedResults.set(canonicalSimId, errorPayload);
      emitSocket?.('whatsapp:fleet:pairing', errorPayload);
      if (mapped.status === 429) {
        throw new PairingRateLimitError(mapped.message, mapped.retryAfterSeconds ?? 60);
      }
      throw err;
    }
  }

  private awaitSingleAttemptPair(
    client: PairingClientLike,
    simId: string,
    digits: string,
    method: PairingMethod,
    emitSocket?: (event: string, payload: unknown) => void,
  ): Promise<PairingHandshakeResult> {
    return new Promise((resolve, reject) => {
      let settled = false;
      let qrSeen = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          reject(new Error(`Pairing handshake timed out for ${simId} (${maskMsisdnAeg043p(digits)})`));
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

      client.once('qr', async (qr: string) => {
        qrSeen = true;
        this.emitStage(simId, 'HANDSHAKE_INIT', digits, emitSocket);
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
          this.emitStage(simId, 'REQUESTING_CODE', digits, emitSocket);
          const code = await requestPairingCodeWithRetry(
            (d) => client.requestPairingCode(d),
            digits,
            {
              hydrationDelayMs: PAIRING_HYDRATION_DELAY_MS,
              retryDelayMs: PAIRING_CODE_RETRY_DELAY_MS,
              maxAttempts: PAIRING_CODE_MAX_ATTEMPTS,
            },
          );
          this.emitStage(simId, 'CODE_READY', digits, emitSocket);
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
            this.emitStage(simId, 'QR_FALLBACK', digits, emitSocket);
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
        finish({
          simId,
          status: 'READY',
          method,
          code: null,
          qr: null,
          expiresAt: null,
        });
      });

      client.once('disconnected', (reason: string) => {
        if (!qrSeen) {
          fail(new Error(reason || 'DISCONNECTED_BEFORE_QR'));
        }
      });
      client.once('auth_failure', (msg: string) => fail(new Error(msg || 'AUTH_FAILURE')));
      client.initialize().catch(fail);
    });
  }
}

export const pairingHandshakeService = new PairingHandshakeService();
