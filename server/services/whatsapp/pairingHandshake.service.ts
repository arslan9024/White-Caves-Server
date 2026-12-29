// server/services/whatsapp/pairingHandshake.service.ts (< 350 lines | AEG-042, AEG-046, TURING-HARDWARE-FAILFAST-020)
import { EventEmitter } from 'node:events';
import { SessionTeardownService, type ActiveClientHandle } from './sessionTeardown.service.js';
import { executeReadyHandoff } from './pairingReadyHandoff.service.js';
import {
  assertCanonicalPhoneDigits,
  isDoublePrefixedSessionId,
  isReservedSovereignMasterDigits,
  isReservedUnderReviewDigits,
  maskMsisdnAeg043p,
  normalizePhoneDigits,
  toCanonicalLocalAuthClientId,
} from './fleet/fleetCanonicalIndex.fp.js';
import {
  getCanonicalMasterDigits,
  toPhoneDigitsClientId,
  tryNormalizeSessionId,
} from './sessionIdCodec.fp.js';
import {
  CANONICAL_AUTH_ROOT_DIR,
  CANONICAL_BACKUPS_ROOT_DIR,
  MASTER_ALIASES_LOWER,
} from './fleet/fleetRoles.constants.js';
import { fleetRolePolicyService } from './fleet/fleetRolePolicy.service.js';
import { cleanScopedSessionLocks, killOrphanedSessionBrowser } from './chromiumLockHygiene.service.js';
import { isSimUnderReview } from './fleet/fleetTelemetryPayload.fp.js';
import {
  mapPairingError,
  PairingRateLimitError,
  type PairingMethod,
} from './pairingPayload.fp.js';
import {
  PAIRING_AUTH_FALLBACK_DELAY_MS,
  PAIRING_AUTH_TIMEOUT_MS,
  PAIRING_PUPPETEER_ARGS,
  PAIRING_PUPPETEER_TIMEOUT_MS,
} from './pairingHandshake.constants.js';
import {
  buildPairingStageEvent,
  type BuildPairingStageOptions,
  type FleetLifecycleEvent,
  type PairingSessionStage,
  type PairingStageEvent,
} from './pairingHandshakeCodec.fp.js';
import { pairingSingleFlightService } from './pairingSingleFlight.service.js';
import { runSingleAttemptPair } from './pairingAttemptRunner.js';
import {
  classifyPairingError,
  transitionPairingStage,
  type PairingStage,
} from '../../../shared/contracts/pairingStageMachine.fp.js';
import {
  PAIRING_SINGLE_ATTEMPT_POLICY,
  SimUnderReviewError,
  type PairingHandshakeResult,
} from './pairingHandshake.types.js';

export { PAIRING_SINGLE_ATTEMPT_POLICY, SimUnderReviewError, type PairingHandshakeResult };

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
    private readonly onFleetStateEvent?: (event: FleetLifecycleEvent) => void,
  ) {
    this.teardownService = new SessionTeardownService(authBaseDir);
  }

  private resolveLookupKey(phoneDigits: string): string {
    return normalizePhoneDigits(phoneDigits) ?? String(phoneDigits ?? '').trim();
  }

  public getCachedResult(phoneDigits: string): PairingHandshakeResult | null {
    const key = this.resolveLookupKey(phoneDigits);
    return this.cachedResults.get(key) ?? this.cachedResults.get(phoneDigits) ?? null;
  }

  public getPairingStatus(phoneDigits: string): {
    result: PairingHandshakeResult | null;
    stage: PairingStageEvent | null;
    stageHistory: readonly PairingStageEvent[];
    inProgress: boolean;
  } {
    const key = this.resolveLookupKey(phoneDigits);
    return {
      result: this.cachedResults.get(key) ?? this.cachedResults.get(phoneDigits) ?? null,
      stage: this.stageCache.get(key) ?? pairingSingleFlightService.getLatestStage(key),
      stageHistory: pairingSingleFlightService.getStageHistory(key),
      inProgress: pairingSingleFlightService.isActive(key),
    };
  }

  public emitStage(
    phoneDigits: string,
    stage: PairingSessionStage,
    digits: string,
    emitSocket?: (event: string, payload: unknown) => void,
    opts?: BuildPairingStageOptions,
  ): PairingStageEvent {
    const key = this.resolveLookupKey(phoneDigits);
    const normalizedSession = tryNormalizeSessionId(key);
    const sessionId =
      opts?.sessionId ?? (normalizedSession.ok ? normalizedSession.sessionId : `session-${key}`);
    const currentMachineStage = this.machineStageCache.get(key) ?? 'IDLE';
    const nextMachineStage = SESSION_TO_MACHINE_STAGE[stage];
    const transition = transitionPairingStage(currentMachineStage, nextMachineStage);
    if (transition.ok) {
      this.machineStageCache.set(key, transition.stage);
    }
    const evt = buildPairingStageEvent(key, stage, digits, new Date().toISOString(), {
      ...opts,
      sessionId,
    });
    this.stageCache.set(key, evt);
    pairingSingleFlightService.recordStage(key, evt);
    emitSocket?.('whatsapp:session:stage', {
      ...evt,
      machineStage: transition.stage,
    });
    return evt;
  }

  private async resolveCanonicalPairingPhone(
    rawPhoneOrId: string,
    digits: string,
  ): Promise<string> {
    const trimmed = String(rawPhoneOrId ?? '').trim();
    if (isDoublePrefixedSessionId(trimmed)) {
      toCanonicalLocalAuthClientId(trimmed);
    }
    const normalizedDigits = normalizePhoneDigits(digits);
    if (normalizedDigits) return normalizedDigits;

    const normalizedInput = normalizePhoneDigits(trimmed);
    if (normalizedInput) return normalizedInput;

    const byPolicy = await fleetRolePolicyService.getPolicyBySim(trimmed);
    if (byPolicy) return byPolicy.phoneDigits;

    if (digits) {
      const byDigitsPolicy = await fleetRolePolicyService.getPolicyBySim(digits);
      if (byDigitsPolicy) return byDigitsPolicy.phoneDigits;
    }
    if (isReservedSovereignMasterDigits(digits) || MASTER_ALIASES_LOWER.has(trimmed.toLowerCase())) {
      return getCanonicalMasterDigits();
    }
    return assertCanonicalPhoneDigits(trimmed);
  }

  public async startHandshake(params: {
    phoneDigits: string;
    digits: string;
    method: PairingMethod;
    forceFreshPair: boolean;
    emitSocket?: (event: string, payload: unknown) => void;
    onPairedReady?: (phoneDigits: string) => Promise<void> | void;
  }): Promise<PairingHandshakeResult> {
    const { phoneDigits, digits, method, forceFreshPair, emitSocket, onPairedReady } = params;

    // TURING-HARDWARE-FAILFAST-020: Enforce UNDER_REVIEW isolation inside startHandshake
    const policyUnderReview =
      (await fleetRolePolicyService.isSimUnderReview(phoneDigits)) ||
      (digits ? await fleetRolePolicyService.isSimUnderReview(digits) : false);
    if (
      policyUnderReview ||
      isReservedUnderReviewDigits(phoneDigits) ||
      isReservedUnderReviewDigits(digits) ||
      isSimUnderReview(phoneDigits) ||
      isSimUnderReview(digits)
    ) {
      throw new SimUnderReviewError(digits || phoneDigits);
    }

    const canonicalPhoneDigits = await this.resolveCanonicalPairingPhone(phoneDigits, digits);
    this.emitStage(canonicalPhoneDigits, 'CLEANING_LOCKS', digits, emitSocket);
    const existing = this.activeClients.get(canonicalPhoneDigits) ?? this.activeClients.get(phoneDigits) ?? null;
    await this.teardownService.teardown(canonicalPhoneDigits, existing, forceFreshPair);
    await killOrphanedSessionBrowser(canonicalPhoneDigits);
    await cleanScopedSessionLocks(this.authBaseDir, canonicalPhoneDigits).catch(() => undefined);
    this.activeClients.delete(canonicalPhoneDigits);
    this.activeClients.delete(phoneDigits);
    this.emitStage(canonicalPhoneDigits, 'LAUNCHING_BROWSER', digits, emitSocket);

    const wwjs = await import('whatsapp-web.js');
    const { Client, LocalAuth } = (wwjs as unknown as { default?: typeof wwjs }).default ?? wwjs;

    const localAuthClientId = digits
      ? toPhoneDigitsClientId(digits)
      : toPhoneDigitsClientId(canonicalPhoneDigits);
    const clientOptions = {
      authStrategy: new LocalAuth({ clientId: localAuthClientId, dataPath: this.authBaseDir }),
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
    this.activeClients.set(canonicalPhoneDigits, client);

    let handoffStarted = false;
    const onAuthenticatedOrReady = async (): Promise<void> => {
      if (handoffStarted) return;
      handoffStarted = true;
      await executeReadyHandoff({
        phoneDigits: canonicalPhoneDigits,
        digits,
        method,
        client,
        authBaseDir: this.authBaseDir,
        backupsBaseDir: this.backupsBaseDir,
        teardownService: this.teardownService,
        activeClients: this.activeClients,
        cachedResults: this.cachedResults,
        setMachineStageIdle: (id) => this.machineStageCache.set(id, 'IDLE'),
        emitStage: (id, st, d, emit, o) => this.emitStage(id, st, d ?? '', emit, o),
        emitSocket,
        onFleetStateEvent: this.onFleetStateEvent,
        onPairedReady,
      });
    };

    let authFallbackTimer: ReturnType<typeof setTimeout> | null = null;
    client.on('authenticated', () => {
      this.emitStage(canonicalPhoneDigits, 'AUTHENTICATED_SYNCING', digits, emitSocket, {
        message: 'Authenticated — logging in to WhatsApp Web…',
      });
      if (!authFallbackTimer) {
        authFallbackTimer = setTimeout(() => {
          void onAuthenticatedOrReady();
        }, PAIRING_AUTH_FALLBACK_DELAY_MS);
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
        phoneDigits: canonicalPhoneDigits,
        digits,
        method,
        emitSocket,
        emitStage: (id, st, d, emit, o) => this.emitStage(id, st, d ?? '', emit, o),
      });
      this.cachedResults.set(canonicalPhoneDigits, result);
      emitSocket?.('whatsapp:fleet:pairing', result);
      return result;
    } catch (err) {
      await this.teardownService.teardown(canonicalPhoneDigits, client, false).catch(() => undefined);
      this.activeClients.delete(canonicalPhoneDigits);
      const mapped = mapPairingError(err);
      const classified = classifyPairingError(err);
      const currentMachineStage = this.machineStageCache.get(canonicalPhoneDigits) ?? 'IDLE';
      const errTransition = transitionPairingStage(currentMachineStage, classified.targetStage);
      if (errTransition.ok) {
        this.machineStageCache.set(canonicalPhoneDigits, errTransition.stage);
      }
      const errorPayload: PairingHandshakeResult = {
        phoneDigits: canonicalPhoneDigits,
        status: 'ERROR',
        method,
        code: null,
        qr: null,
        expiresAt: null,
        error: mapped.message,
      };
      this.cachedResults.set(canonicalPhoneDigits, errorPayload);
      this.emitStage(canonicalPhoneDigits, 'ERROR', digits, emitSocket, {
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
