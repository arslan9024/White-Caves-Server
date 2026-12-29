// sequenceIndex: 1.1.8.1.1.1419.1.2.4 — Linda WhatsApp Fleet · Connect / Reconnect · Service
import path from 'node:path';
import qrcode from 'qrcode';
import { WhatsAppEngineStatus, type WhatsAppEngine } from './WhatsAppEngine.js';
import type { PoolAccountConfig } from './lindaPoolAccountsConfig.js';
import { whatsAppFleetPersistenceService } from './WhatsAppFleetPersistenceService.js';
import { sessionRecoveryService } from './recovery/sessionRecovery.service.js';
import { sessionVaultService } from './recovery/sessionVault.service.js';
import { fleetLifecycleTracker } from './lifecycle/fleetLifecycle.js';
import { maskMsisdnAeg043p } from './fleet/fleetCanonicalIndex.fp.js';
import {
  createCanonicalSimSnapshot,
  verifyAndRestoreCanonicalSimSnapshot,
} from './fleet/fleetCanonicalSnapshot.service.js';
import { fleetRolePolicyService } from './fleet/fleetRolePolicy.service.js';
import { fleetTelemetryBroadcaster } from './fleet/fleetTelemetryBroadcaster.service.js';
import { SimUnderReviewError } from './pairingHandshake.service.js';
import { waitForAnyActivePairing } from './pairingAttemptRunner.js';
import { sessionProfileMutex } from './SessionProfileMutex.js';
import { cleanStaleSingletonLocks } from './chromiumProfileLock.service.js';
import { LINDA_SESSIONS_PATH } from '../../config/env.js';
import { createLogger } from '../../utils/logger.js';
import { waitForEngineSettlement } from './lindaPoolSettlement.js';
import type {
  AccountConnectSummary,
  AccountFinder,
  AccountQrResult,
  EngineGetter,
  ResolvedAccountPaths,
} from './lindaPoolConnectionManager.types.js';
import {
  buildConnectSummary,
  buildEmptyQrResponse,
  buildSynthesizedPoolAccount,
  checkPairingCooldownWindow,
  isCanonicalPhoneDigits,
  isPoolAccountUnderReview,
  resolveAccountPaths,
  toCanonicalDigits,
} from './lindaPoolConnectionManager.fp.js';

export type { AccountConnectSummary, AccountFinder, AccountQrResult, EngineGetter };

const log = createLogger('LindaPoolConnection');

export class LindaPoolConnectionManager {
  private readonly connectInFlight = new Map<string, Promise<void>>();
  private readonly pairingCooldowns = new Map<string, number>();

  constructor(
    private readonly findAccount: AccountFinder,
    private readonly getEngineForAccount: EngineGetter,
  ) {}

  private async resolveOrSynthesizeAccount(idOrPhone: string): Promise<PoolAccountConfig> {
    const direct = this.findAccount(idOrPhone);
    if (direct) return direct;

    const needle = toCanonicalDigits(idOrPhone);
    const persisted = await whatsAppFleetPersistenceService.listPersistedSessions();
    const match = persisted.find(
      (s) =>
        s.sessionId === idOrPhone ||
        s.phoneDigits === idOrPhone ||
        (needle.length >= 7 && s.phoneDigits === needle),
    );
    if (match?.phoneDigits && isCanonicalPhoneDigits(match.phoneDigits)) {
      return buildSynthesizedPoolAccount(match.phoneDigits, match.sessionId);
    }
    if (isCanonicalPhoneDigits(needle)) {
      return buildSynthesizedPoolAccount(needle);
    }
    throw new Error(`WhatsApp account "${maskMsisdnAeg043p(idOrPhone)}" not found in fleet pool`);
  }

  private recordBootLifecycleEvent(phoneDigits: string, sessionId: string, sessionDir: string): void {
    void whatsAppFleetPersistenceService
      .recordLifecycleEvent({
        phoneDigits,
        sessionId,
        eventType: 'BOOT',
        state: 'DISCONNECTED',
        authDirPath: sessionDir,
        reason: 'AUTO_REGISTER_ON_CONNECT',
      } as Parameters<typeof whatsAppFleetPersistenceService.recordLifecycleEvent>[0])
      .catch(() => undefined);
  }

  private async executeSingleFlightBoot(
    engine: WhatsAppEngine,
    paths: ResolvedAccountPaths,
    maskedPhone: string,
  ): Promise<void> {
    const { phoneDigits, sessionId, sessionDir, authRoot, backupsRoot } = paths;
    const hasCanonicalDigits = isCanonicalPhoneDigits(phoneDigits);

    if (hasCanonicalDigits) {
      const restoreRes = verifyAndRestoreCanonicalSimSnapshot({
        phoneDigits,
        authRoot,
        backupsRoot,
        isUnderReview: false,
        onRecoveryEvent: (ev) => {
          if (ev.tier === 'FAILED') {
            fleetTelemetryBroadcaster.emitSessionRecovery({ phoneDigits, tier: 'FAILED', detail: ev.detail });
          }
        },
      });
      if (restoreRes.status === 'QUARANTINED') {
        log.warn(`Canonical snapshot quarantined for ${sessionId} (${maskedPhone}); awaiting fresh pairing`);
        return;
      }
      await waitForAnyActivePairing();
    }

    const releaseProfileMutex = await sessionProfileMutex.acquire(sessionId);
    let res: Awaited<ReturnType<typeof sessionRecoveryService.bootWithVaultRecovery>>;
    try {
      await cleanStaleSingletonLocks(sessionDir);
      res = await sessionRecoveryService.bootWithVaultRecovery(sessionId, sessionDir, () => engine.initialize());
    } finally {
      releaseProfileMutex();
    }
    if (!res.ok) {
      log.error(`Failed initializing ${maskedPhone}: ${res.error}`);
      return;
    }

    if (!engine.isConnected() && engine.getStatus() === WhatsAppEngineStatus.AUTHENTICATING && !engine.getQRCode()) {
      await waitForEngineSettlement(engine);
    }

    if (hasCanonicalDigits && engine.isConnected()) {
      const snap = createCanonicalSimSnapshot({ phoneDigits, authRoot, backupsRoot, isUnderReview: false });
      if (snap.ok && snap.sha256) {
        await fleetRolePolicyService.updateSnapshotDigest(phoneDigits, snap.sha256).catch(() => undefined);
      }
    }
  }

  public async connectAccount(idOrPhone: string): Promise<AccountConnectSummary> {
    const account = await this.resolveOrSynthesizeAccount(idOrPhone);
    const maskedPhone = maskMsisdnAeg043p(account.phoneNumber);
    const paths = resolveAccountPaths(account);
    const { phoneDigits, sessionId, sessionDir } = paths;

    this.recordBootLifecycleEvent(phoneDigits, sessionId, sessionDir);

    if (isPoolAccountUnderReview(account, (id) => fleetRolePolicyService.isSimUnderReviewSync(id))) {
      log.warn(`Skipping connectAccount for UNDER_REVIEW line ${maskedPhone}`);
      return buildConnectSummary(account, phoneDigits, WhatsAppEngineStatus.DISCONNECTED, false, false);
    }

    const engine = this.getEngineForAccount(account);
    if (!engine.isConnected() && engine.getStatus() !== WhatsAppEngineStatus.AUTHENTICATING) {
      if (!this.connectInFlight.has(sessionId)) {
        const bootPromise = this.executeSingleFlightBoot(engine, paths, maskedPhone)
          .catch((err: unknown) => log.error(`Failed initializing ${maskedPhone}:`, err))
          .finally(() => {
            this.connectInFlight.delete(sessionId);
          });
        this.connectInFlight.set(sessionId, bootPromise);
      }
    }

    const pending = this.connectInFlight.get(sessionId);
    if (pending) {
      await pending;
    } else if (!engine.isConnected() && engine.getStatus() === WhatsAppEngineStatus.AUTHENTICATING && !engine.getQRCode()) {
      await waitForEngineSettlement(engine);
    }

    return buildConnectSummary(account, phoneDigits, engine.getStatus(), engine.isConnected(), Boolean(engine.getQRCode()));
  }

  public async connectAllAccounts(accounts: PoolAccountConfig[], staggerMs = 2500): Promise<AccountConnectSummary[]> {
    const results: AccountConnectSummary[] = [];
    for (let i = 0; i < accounts.length; i++) {
      if (isPoolAccountUnderReview(accounts[i], (id) => fleetRolePolicyService.isSimUnderReviewSync(id))) continue;
      results.push(await this.connectAccount(accounts[i].phoneNumber));
      if (staggerMs > 0 && i < accounts.length - 1) {
        await new Promise((resolve) => setTimeout(resolve, staggerMs));
      }
    }
    return results;
  }

  public async shutdownAll(accounts: PoolAccountConfig[]) {
    for (const account of accounts) {
      if (isPoolAccountUnderReview(account, (id) => fleetRolePolicyService.isSimUnderReviewSync(id))) continue;
      const engine = this.getEngineForAccount(account);
      if (engine.isConnected()) await engine.disconnect().catch(() => undefined);

      const { phoneDigits, sessionId, authRoot, backupsRoot } = resolveAccountPaths(account);
      if (isCanonicalPhoneDigits(phoneDigits)) {
        const snap = createCanonicalSimSnapshot({ phoneDigits, authRoot, backupsRoot, isUnderReview: false });
        if (snap.ok && snap.sha256) {
          await fleetRolePolicyService.updateSnapshotDigest(phoneDigits, snap.sha256).catch(() => undefined);
        }
        fleetLifecycleTracker.recordStage(
          phoneDigits,
          '7.GRACEFUL_SHUTDOWN',
          snap.ok ? 'OK' : 'WARN',
          snap.ok ? 'PERSIST_SNAPSHOT_AND_CLOSE' : `PERSIST_SNAPSHOT_AND_CLOSE:${snap.reason ?? 'SKIPPED'}`,
        );
      } else {
        const fallbackDir = path.resolve(LINDA_SESSIONS_PATH, sessionId);
        await sessionVaultService.createSnapshot(sessionId, fallbackDir, 'latest').catch((err: unknown) => {
          log.warn(`Pre-shutdown snapshot skipped for ${sessionId}: ${err instanceof Error ? err.message : String(err)}`);
        });
        fleetLifecycleTracker.recordStage(account.id, '7.GRACEFUL_SHUTDOWN', 'OK', 'PERSIST_SNAPSHOT_AND_CLOSE');
      }
    }
    sessionVaultService.pruneQuarantine();
  }

  public getVaultHealth(accounts: PoolAccountConfig[]) {
    return accounts.map((account) => {
      const { phoneDigits, sessionId } = resolveAccountPaths(account);
      const engine = this.getEngineForAccount(account);
      return {
        phoneDigits,
        sessionId,
        phoneNumber: maskMsisdnAeg043p(account.phoneNumber),
        simTier: account.simTier,
        isConnected: engine.isConnected(),
        status: engine.getStatus(),
        vault: sessionVaultService.getVaultStatus(sessionId),
      };
    });
  }

  public async disconnectAccount(idOrPhone: string) {
    const account = this.findAccount(idOrPhone);
    if (!account) throw new Error(`WhatsApp account "${maskMsisdnAeg043p(idOrPhone)}" not found in fleet pool`);
    await this.getEngineForAccount(account).disconnect();
    return { account: maskMsisdnAeg043p(account.phoneNumber), disconnected: true };
  }

  public async getAccountQr(idOrPhone: string): Promise<AccountQrResult> {
    const account = this.findAccount(idOrPhone);
    if (!account) throw new Error(`WhatsApp account "${maskMsisdnAeg043p(idOrPhone)}" not found in fleet pool`);
    const engine = this.getEngineForAccount(account);
    const maskedPhone = maskMsisdnAeg043p(account.phoneNumber);
    const rawQr = engine.getQRCode();
    if (!rawQr) {
      return buildEmptyQrResponse(maskedPhone, account.simTier, engine.isConnected(), engine.getStatus());
    }
    const qrCode = await qrcode.toDataURL(rawQr, { margin: 2, scale: 6 });
    return {
      phoneNumber: maskedPhone,
      simTier: account.simTier,
      isConnected: false,
      status: engine.getStatus(),
      qrCode,
      rawQr,
    };
  }

  public async requestAccountPairingCode(idOrPhone: string) {
    const account = this.findAccount(idOrPhone);
    if (!account) throw new Error(`WhatsApp account "${maskMsisdnAeg043p(idOrPhone)}" not found in fleet pool`);
    const maskedPhone = maskMsisdnAeg043p(account.phoneNumber);
    const { phoneDigits, sessionId, sessionDir } = resolveAccountPaths(account);

    this.recordBootLifecycleEvent(phoneDigits, sessionId, sessionDir);
    if (isPoolAccountUnderReview(account, (id) => fleetRolePolicyService.isSimUnderReviewSync(id))) {
      throw new SimUnderReviewError(maskedPhone);
    }

    const cooldownCheck = checkPairingCooldownWindow(this.pairingCooldowns.get(account.phoneNumber), Date.now());
    if (!cooldownCheck.allowed) {
      throw new Error(`Pairing code rate-limited for ${maskedPhone}. Retry in ${cooldownCheck.retryAfterSec}s.`);
    }

    const engine = this.getEngineForAccount(account);
    if (engine.isConnected()) {
      return { phoneNumber: maskedPhone, simTier: account.simTier, pairingCode: '', instructions: 'Device is already connected and active.' };
    }

    const status = engine.getStatus();
    if (
      status === WhatsAppEngineStatus.DISCONNECTED ||
      status === WhatsAppEngineStatus.ERROR ||
      status === WhatsAppEngineStatus.RECONNECTING ||
      (status === WhatsAppEngineStatus.AUTHENTICATING && !engine.getQRCode())
    ) {
      await engine.disconnect().catch(() => {});
    }

    const pairingCode = await engine.requestPairingCode(phoneDigits);
    this.pairingCooldowns.set(account.phoneNumber, Date.now());
    return {
      phoneNumber: maskedPhone,
      simTier: account.simTier,
      pairingCode,
      instructions: 'Open WhatsApp on phone → Linked Devices → Link with phone number → Enter code',
    };
  }
}
