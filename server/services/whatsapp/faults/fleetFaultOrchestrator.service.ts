import path from 'node:path';
import {
  classifyDisconnectReason,
  maskFaultPayload,
  type WhatsAppFaultCode,
} from './faultTaxonomy.fp.js';
import { SessionInvalidationService } from './sessionInvalidation.service.js';
import { BrowserCrashRecoveryService } from './browserCrashRecovery.service.js';
import {
  selectStaleSimsForProbe,
  type SimHeartbeatRecord,
} from './heartbeatWatchdog.fp.js';
import { clearScopedLocalAuthLocks, withSimInitMutex } from './localAuthLockGuard.service.js';

export const WATCHDOG_INTERVAL_MS = 30_000;

export interface FleetFaultOrchestratorDeps {
  authRootDir?: string;
  relaunchClient: (phoneDigits: string) => Promise<void>;
  updateSimState?: (phoneDigits: string, state: 'NEEDS_PAIRING') => Promise<void>;
  emitSocket?: (event: string, payload: Record<string, unknown>) => void;
  getSimsMap?: () => ReadonlyMap<string, SimHeartbeatRecord>;
}

export interface RecoverSimResult {
  ok: boolean;
  status: string;
  faultCode: WhatsAppFaultCode;
  error?: string;
}

/**
 * OOP Coordinator & Socket.IO / REST Wiring for WhatsApp Fleet Fault Isolation.
 */
export class FleetFaultOrchestratorService {
  private readonly authRootDir: string;
  private readonly invalidationService: SessionInvalidationService;
  private readonly crashRecoveryService: BrowserCrashRecoveryService;
  private readonly emitSocket?: (event: string, payload: Record<string, unknown>) => void;
  private readonly getSimsMap?: () => ReadonlyMap<string, SimHeartbeatRecord>;
  private watchdogTimer: ReturnType<typeof setInterval> | null = null;

  constructor(deps: FleetFaultOrchestratorDeps) {
    this.authRootDir = deps.authRootDir ?? path.resolve(process.cwd(), '.wwebjs_auth');
    this.emitSocket = deps.emitSocket;
    this.getSimsMap = deps.getSimsMap;

    this.invalidationService = new SessionInvalidationService({
      authRootDir: this.authRootDir,
      updateSimState: deps.updateSimState,
      emitSocket: (event, payload) => this.emitSocket?.(event, { ...payload }),
    });

    this.crashRecoveryService = new BrowserCrashRecoveryService({
      relaunchClient: deps.relaunchClient,
      emitSocket: this.emitSocket,
    });
  }

  startWatchdog(): void {
    if (this.watchdogTimer) return;
    this.watchdogTimer = setInterval(() => {
      void this.runWatchdogSweep();
    }, WATCHDOG_INTERVAL_MS);
  }

  stopWatchdog(): void {
    if (this.watchdogTimer) {
      clearInterval(this.watchdogTimer);
      this.watchdogTimer = null;
    }
  }

  async runWatchdogSweep(nowMs: number = Date.now()): Promise<string[]> {
    if (!this.getSimsMap) return [];
    const stalePhoneDigits = selectStaleSimsForProbe(this.getSimsMap(), nowMs);
    for (const phoneDigits of stalePhoneDigits) {
      this.emitSocket?.('whatsapp:fleet:fault', {
        ...maskFaultPayload(phoneDigits, null, {
          faultCode: 'STALE_HEARTBEAT',
          requiresRelink: false,
          message: 'Heartbeat exceeded 60s threshold',
        }),
      });
    }
    return stalePhoneDigits;
  }

  async handleDisconnect(
    phoneDigits: string,
    reason: string | number,
    err?: Error,
    rawPhone?: string | null,
  ): Promise<RecoverSimResult> {
    const faultCode = classifyDisconnectReason(reason, err);
    return this.recoverSim(phoneDigits, faultCode, rawPhone, err);
  }

  async recoverSim(
    phoneDigits: string,
    faultCode: WhatsAppFaultCode,
    rawPhone?: string | null,
    err?: Error,
  ): Promise<RecoverSimResult> {
    if (faultCode === 'SESSION_INVALIDATED') {
      const res = await this.invalidationService.handleInvalidation(
        phoneDigits,
        err?.message ?? 'SESSION_INVALIDATED',
        rawPhone,
      );
      return { ok: res.ok, status: res.status, faultCode, error: res.error };
    }

    if (faultCode === 'LOCK_CONFLICT') {
      const lockRes = await clearScopedLocalAuthLocks(this.authRootDir, phoneDigits);
      if (!lockRes.ok) {
        return { ok: false, status: lockRes.status, faultCode, error: lockRes.error };
      }
      const mutexRes = await withSimInitMutex(phoneDigits, () =>
        this.crashRecoveryService.recoverFromCrash(phoneDigits, rawPhone, err),
      );
      return {
        ok: mutexRes.ok,
        status: mutexRes.status,
        faultCode,
      };
    }

    const crashRes = await this.crashRecoveryService.recoverFromCrash(phoneDigits, rawPhone, err);
    return {
      ok: crashRes.ok,
      status: crashRes.status,
      faultCode,
      error: crashRes.error,
    };
  }
}
