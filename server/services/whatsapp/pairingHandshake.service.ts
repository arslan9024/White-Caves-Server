// server/services/whatsapp/pairingHandshake.service.ts (< 350 lines | AEG-042, AEG-046, TURING-HARDWARE-FAILFAST-020)
import { EventEmitter } from 'node:events';
import { lindaMultiSimPool } from './LindaMultiSimPoolService.js';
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
import { cleanScopedSessionLocks } from './chromiumLockHygiene.service.js';
import { isSimUnderReview } from './fleet/fleetTelemetryPayload.fp.js';
import { persistCanonicalReadySnapshot } from './engine/pairingReadyBackup.js';
import {
  mapPairingError,
  PairingRateLimitError,
  type PairingMethod,
} from './pairingPayload.fp.js';
import {
  PAIRING_AUTH_TIMEOUT_MS,
  PAIRING_BROWSER_LAUNCH_TIMEOUT_MS,
  PAIRING_CODE_GEN_TIMEOUT_MS,
  PAIRING_CODE_MAX_ATTEMPTS,
  PAIRING_CODE_RETRY_DELAY_MS,
  PAIRING_CODE_TTL_MS,
  PAIRING_HYDRATION_DELAY_MS,
  PAIRING_PUPPETEER_ARGS,
  PAIRING_PUPPETEER_TIMEOUT_MS,
  PAIRING_WA_WEB_LOAD_TIMEOUT_MS,
} from './pairingHandshake.constants.js';
import {
  buildPairingStageEvent,
  isMinifiedPairingRejectionError,
  requestPairingCodeWithRetry,
  type BuildPairingStageOptions,
  type PairingSessionStage,
  type PairingStageEvent,
} from './pairingHandshakeCodec.fp.js';
import { pairingSingleFlightService } from './pairingSingleFlight.service.js';
import { writeAtomicDeviceStatus } from './deviceStatusSync.service.js';
import { normalizeSessionId } from './sessionIdCodec.fp.js';
import { runSingleAttemptPair } from './pairingAttemptRunner.js';
import {
  classifyPairingError,
  transitionPairingStage,
  type PairingStage,
} from '../../../shared/contracts/pairingStageMachine.fp.js';

const SESSION_TO_MACHINE_STAGE: Readonly<Record<PairingSessionStage, PairingStage>> = {
  CLEANING_LOCKS: 'INITIALIZING',
  CLEANING_AUTH: 'INITIALIZING',
  LAUNCHING_BROWSER: 'INITIALIZING',
  LOADING_WA_WEB: 'INITIALIZING',
  HANDSHAKE_INIT: 'INITIALIZING',
  REQUESTING_CODE: 'PAIRING',
  QR_READY: 'CODE_READY',
  CODE_READY: 'CODE_READY',
  QR_FALLBACK: 'CODE_READY',
  AUTHENTICATED_SYNCING: 'SYNCING',
  CONNECTED: 'READY',
  READY: 'READY',
  ERROR: 'FAILED',
};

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
  private readonly machineStageCache = new Map<string, PairingStage>();
  private readonly teardownService: SessionTeardownService;

  constructor(
    private readonly authBaseDir = process.env.WWEBJS_AUTH_ROOT || CANONICAL_AUTH_ROOT_DIR,
    private readonly backupsBaseDir = process.env.WWEBJS_BACKUPS_ROOT || CANONICAL_BACKUPS_ROOT_DIR,
  ) {
    this.teardownService = new SessionTeardownService(authBaseDir);
  }

  public getCachedResult(simId: string): PairingHandshakeResult | null {
    return this.cachedResults.get(simId) ?? null;
  }

  public getPairingStatus(simId: string): {
    result: PairingHandshakeResult | null;
    stage: PairingStageEvent | null;
    stageHistory: readonly PairingStageEvent[];
    inProgress: boolean;
  } {
    return {
      result: this.cachedResults.get(simId) ?? null,
      stage: this.stageCache.get(simId) ?? pairingSingleFlightService.getLatestStage(simId),
      stageHistory: pairingSingleFlightService.getStageHistory(simId),
      inProgress: pairingSingleFlightService.isActive(simId),
    };
  }

  public emitStage(
    simId: string,
    stage: PairingSessionStage,
    digits: string,
    emitSocket?: (event: string, payload: unknown) => void,
    opts?: BuildPairingStageOptions,
  ): PairingStageEvent {
    const sessionId = opts?.sessionId ?? normalizeSessionId(simId);
    const currentMachineStage = this.machineStageCache.get(simId) ?? 'IDLE';
    const nextMachineStage = SESSION_TO_MACHINE_STAGE[stage];
    const transition = transitionPairingStage(currentMachineStage, nextMachineStage);
    if (transition.ok) {
      this.machineStageCache.set(simId, transition.stage);
    }
    const evt = buildPairingStageEvent(simId, stage, digits, new Date().toISOString(), {
      ...opts,
      sessionId,
    });
    this.stageCache.set(simId, evt);
    pairingSingleFlightService.recordStage(simId, evt);
    emitSocket?.('whatsapp:session:stage', {
      ...evt,
      machineStage: transition.stage,
    });
    return evt;
  }

  private async resolveCanonicalPairingSim(
    simId: string,
    digits: string,
  ): Promise<{ simIndex: number; canonicalSimId: string }> {
    const trimmed = String(simId ?? '').trim();
    if (isDoublePrefixedSessionId(trimmed)) toCanonicalLocalAuthClientId(trimmed);
    const directIndex = parseCanonicalSimIndex(trimmed);
    if (directIndex !== null) return { simIndex: directIndex, canonicalSimId: formatCanonicalSimId(directIndex) };
    const bySimPolicy = await fleetRolePolicyService.getPolicyBySim(trimmed);
    if (bySimPolicy) return { simIndex: bySimPolicy.simIndex, canonicalSimId: bySimPolicy.simId };
    if (digits) {
      const byDigitsPolicy = await fleetRolePolicyService.getPolicyBySim(digits);
      if (byDigitsPolicy) return { simIndex: byDigitsPolicy.simIndex, canonicalSimId: byDigitsPolicy.simId };
    }
    if (isReservedSovereignMasterDigits(digits) || MASTER_ALIASES_LOWER.has(trimmed.toLowerCase())) {
      return { simIndex: SOVEREIGN_MASTER_SIM_INDEX, canonicalSimId: formatCanonicalSimId(SOVEREIGN_MASTER_SIM_INDEX) };
    }
    if (digits.length >= 7) {
      const roles = await fleetRolePolicyService.listSimRoles();
      const maxIndex = roles.reduce((max, r) => (r.simIndex > max ? r.simIndex : max), 0);
      const nextIndex = Math.max(1, maxIndex + 1);
      return { simIndex: nextIndex, canonicalSimId: formatCanonicalSimId(nextIndex) };
    }
    const validatedClientId = toCanonicalLocalAuthClientId(trimmed);
    return { simIndex: parseCanonicalSimIndex(validatedClientId) ?? 1, canonicalSimId: validatedClientId };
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
    this.emitStage(canonicalSimId, 'CLEANING_LOCKS', digits, emitSocket);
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

      this.emitStage(canonicalSimId, 'CONNECTED', digits, emitSocket);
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
      void lindaMultiSimPool.connectAccount(canonicalSimId).catch(() => undefined);

      // Release temporary Chromium LocalAuth lock, create .tar.gz + .sha256, and register policy
      void this.teardownService
        .teardown(canonicalSimId, client, false)
        .catch(() => undefined)
        .finally(async () => {
          if (this.activeClients.get(canonicalSimId) === client) {
            this.activeClients.delete(canonicalSimId);
          }
          if (digits) {
            try {
              writeAtomicDeviceStatus(
                digits,
                normalizeSessionId(canonicalSimId),
                undefined,
                new Date().toISOString(),
                `${process.pid}.${Date.now()}`,
              );
            } catch {
              // Non-fatal if device-status dir is read-only in tests
            }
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

    let authFallbackTimer: ReturnType<typeof setTimeout> | null = null;
    client.on('authenticated', () => {
      this.emitStage(canonicalSimId, 'AUTHENTICATED_SYNCING', digits, emitSocket, {
        message: 'Authenticated — logging in to WhatsApp Web…',
      });
      if (!authFallbackTimer) {
        authFallbackTimer = setTimeout(() => {
          void onAuthenticatedOrReady();
        }, 15_000);
      }
    });
    client.on('ready', () => {
      if (authFallbackTimer) {
        clearTimeout(authFallbackTimer);
        authFallbackTimer = null;
      }
      void onAuthenticatedOrReady();
    });

    try {
      const result = await runSingleAttemptPair({
        client,
        simId: canonicalSimId,
        digits,
        method,
        emitSocket,
        emitStage: (sId, st, d, emit, o) => this.emitStage(sId, st, d, emit, o),
      });
      this.cachedResults.set(canonicalSimId, result);
      this.cachedResults.set(simId, result);
      emitSocket?.('whatsapp:fleet:pairing', result);
      return result;
    } catch (err) {
      await this.teardownService.teardown(canonicalSimId, client, false).catch(() => undefined);
      this.activeClients.delete(canonicalSimId);
      const mapped = mapPairingError(err);
      const classified = classifyPairingError(err);
      const currentMachineStage = this.machineStageCache.get(canonicalSimId) ?? 'IDLE';
      const errTransition = transitionPairingStage(currentMachineStage, classified.targetStage);
      if (errTransition.ok) {
        this.machineStageCache.set(canonicalSimId, errTransition.stage);
      }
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
      this.emitStage(canonicalSimId, 'ERROR', digits, emitSocket, {
        error: classified.userMessage,
        errorCode: classified.code,
        retryAfterSeconds: classified.retryAfterSeconds > 0 ? classified.retryAfterSeconds : (mapped.retryAfterSeconds ?? null),
        message: classified.userMessage,
      });
      emitSocket?.('whatsapp:fleet:pairing', errorPayload);
      if (mapped.status === 429) {
        throw new PairingRateLimitError(mapped.message, mapped.retryAfterSeconds ?? 60);
      }
      throw err;
    }
  }
}

export const pairingHandshakeService = new PairingHandshakeService();
