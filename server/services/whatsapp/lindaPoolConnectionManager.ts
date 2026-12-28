// sequenceIndex: 1.1.8.1.1.1419.1.2.4 — Linda WhatsApp Fleet · Connect / Reconnect · Service
import path from 'node:path';
import qrcode from 'qrcode';
import { WhatsAppEngineStatus, type WhatsAppEngine } from './WhatsAppEngine.js';
import {
  isPrimaryMasterAccount,
  type PoolAccountConfig,
} from './lindaPoolAccountsConfig.js';
import { whatsAppFleetPersistenceService } from './WhatsAppFleetPersistenceService.js';
import { toDigitsOnly, toE164 } from '../../../shared/contracts/phoneNumber.fp.js';
import { sessionRecoveryService } from './recovery/sessionRecovery.service.js';
import { sessionVaultService } from './recovery/sessionVault.service.js';
import { fleetLifecycleTracker } from './lifecycle/fleetLifecycle.js';
import {
  formatCanonicalSessionId,
  isReservedUnderReviewDigits,
  maskMsisdnAeg043p,
  parseCanonicalSimIndex,
  resolveCanonicalAuthDir,
} from './fleet/fleetCanonicalIndex.fp.js';
import {
  createCanonicalSimSnapshot,
  verifyAndRestoreCanonicalSimSnapshot,
} from './fleet/fleetCanonicalSnapshot.service.js';
import { fleetRolePolicyService } from './fleet/fleetRolePolicy.service.js';
import {
  CANONICAL_AUTH_ROOT_DIR,
  CANONICAL_BACKUPS_ROOT_DIR,
  SOVEREIGN_MASTER_SIM_INDEX,
} from './fleet/fleetRoles.constants.js';
import { fleetTelemetryBroadcaster } from './fleet/fleetTelemetryBroadcaster.service.js';
import { isSimUnderReview } from './fleet/fleetTelemetryPayload.fp.js';
import { SimUnderReviewError } from './pairingHandshake.service.js';
import { waitForAnyActivePairing } from './pairingAttemptRunner.js';
import { sessionProfileMutex } from './SessionProfileMutex.js';
import { cleanStaleSingletonLocks } from './chromiumProfileLock.service.js';
import { LINDA_SESSIONS_PATH } from '../../config/env.js';
import { createLogger } from '../../utils/logger.js';
import { waitForEngineSettlement } from './lindaPoolSettlement.js';

const log = createLogger('LindaPoolConnection');

export type AccountFinder = (idOrPhone: string) => PoolAccountConfig | undefined;
export type EngineGetter = (account: PoolAccountConfig) => WhatsAppEngine;

function resolveCanonicalPoolSimIndex(account: PoolAccountConfig): number | null {
  if (typeof account.simIndex === 'number' && Number.isInteger(account.simIndex) && account.simIndex >= 0) {
    return account.simIndex;
  }
  const byId = parseCanonicalSimIndex(account.id);
  if (byId !== null) return byId;
  const bySession = parseCanonicalSimIndex(account.sessionId);
  if (bySession !== null) return bySession;
  if (isPrimaryMasterAccount(account)) return SOVEREIGN_MASTER_SIM_INDEX;
  return fleetRolePolicyService.getPolicyBySimSync(account.phoneNumber || account.id)?.simIndex ?? null;
}

function toCanonicalDigits(raw: string): string {
  const e164 = toE164(raw);
  return e164 ? toDigitsOnly(e164) : raw.replace(/\D/g, '');
}

function isAccountUnderReview(account: PoolAccountConfig): boolean {
  const digits = toCanonicalDigits(account.phoneNumber);
  return (
    isReservedUnderReviewDigits(digits) ||
    isSimUnderReview(digits) ||
    fleetRolePolicyService.isSimUnderReviewSync(digits || account.id)
  );
}

export class LindaPoolConnectionManager {
  private readonly connectInFlight = new Map<string, Promise<void>>();
  private readonly pairingCooldowns = new Map<string, number>();

  constructor(
    private readonly findAccount: AccountFinder,
    private readonly getEngineForAccount: EngineGetter,
  ) {}

  private resolveAccountPaths(account: PoolAccountConfig): {
    simIndex: number | null;
    sessionId: string;
    sessionDir: string;
    authRoot: string;
    backupsRoot: string;
  } {
    const simIndex = resolveCanonicalPoolSimIndex(account);
    const authRoot = path.resolve(
      process.cwd(),
      process.env.WWEBJS_AUTH_ROOT || CANONICAL_AUTH_ROOT_DIR,
    );
    const backupsRoot = path.resolve(
      process.cwd(),
      process.env.WWEBJS_BACKUPS_ROOT || CANONICAL_BACKUPS_ROOT_DIR,
    );
    if (simIndex !== null) {
      return {
        simIndex,
        sessionId: formatCanonicalSessionId(simIndex),
        sessionDir: resolveCanonicalAuthDir(authRoot, simIndex),
        authRoot,
        backupsRoot,
      };
    }
    const digits = toCanonicalDigits(account.phoneNumber);
    const sessionId = account.sessionId || `session-${digits}`;
    return {
      simIndex: null,
      sessionId,
      sessionDir: path.resolve(LINDA_SESSIONS_PATH, `session-${digits}`),
      authRoot: path.resolve(LINDA_SESSIONS_PATH),
      backupsRoot,
    };
  }

  public async connectAccount(idOrPhone: string) {
    // 1.1.1.1.1: Resolve account from in-memory pool, falling back to config SSOT
    let account = this.findAccount(idOrPhone);
    if (!account) {
      const needle = idOrPhone.replace(/\D/g, '');
      const persisted = await whatsAppFleetPersistenceService.listPersistedSessions();
      const match = persisted.find(
        (s) =>
          s.sessionId === idOrPhone ||
          s.simId === idOrPhone ||
          (needle.length >= 8 && s.simId.replace(/\D/g, '') === needle),
      );
      if (match) {
        const indexMatch = /^sim-(\d+)$/.exec(match.simId);
        const simIndex = indexMatch ? Number(indexMatch[1]) : undefined;
        const isMaster = simIndex === 0;
        account = {
          id: match.simId,
          ...(simIndex !== undefined ? { simIndex } : {}),
          phoneNumber: needle.length >= 8 ? idOrPhone : match.simId,
          sessionId: match.sessionId,
          displayName: match.simId,
          role: isMaster ? 'master' : 'servant',
          simTier: isMaster ? 'PRIMARY_MASTER_CLOSER' : 'HUNTER_OUTREACH',
          hourlyLimit: isMaster ? 40 : 25,
        };
      }
    }
    if (!account) {
      const normalizedDigits = String(idOrPhone).replace(/\D/g, '');
      if (normalizedDigits.length >= 8) {
        const e164 = normalizedDigits.startsWith('+') ? normalizedDigits : `+${normalizedDigits}`;
        account = {
          id: e164,
          phoneNumber: e164,
          sessionId: `session-${normalizedDigits}`,
          displayName: e164,
          role: 'servant',
          simTier: 'HUNTER_OUTREACH',
          hourlyLimit: 25,
        };
      }
    }
    if (!account) throw new Error(`WhatsApp account "${maskMsisdnAeg043p(idOrPhone)}" not found in SIM pool`);
    const maskedPhone = maskMsisdnAeg043p(account.phoneNumber);

    const { simIndex, sessionId, sessionDir, authRoot, backupsRoot } = this.resolveAccountPaths(account);
    const canonicalSimId = typeof simIndex === 'number' ? `sim-${simIndex}` : account.id;
    await whatsAppFleetPersistenceService
      .recordLifecycleEvent({
        simId: canonicalSimId,
        sessionId,
        eventType: 'BOOT',
        state: 'DISCONNECTED',
        authDirPath: sessionDir,
        reason: 'AUTO_REGISTER_ON_CONNECT',
      })
      .catch(() => undefined);

    if (isAccountUnderReview(account)) {
      log.warn(`Skipping connectAccount for UNDER_REVIEW SIM ${maskedPhone}`);
      return {
        account: maskedPhone,
        displayName: account.displayName,
        simTier: account.simTier,
        status: WhatsAppEngineStatus.DISCONNECTED,
        isConnected: false,
        qrAvailable: false,
      };
    }

    const engine = this.getEngineForAccount(account);

    if (!engine.isConnected() && engine.getStatus() !== WhatsAppEngineStatus.AUTHENTICATING) {
      if (!this.connectInFlight.has(sessionId)) {
        const bootPromise = (async () => {
          if (simIndex !== null) {
            const restoreRes = verifyAndRestoreCanonicalSimSnapshot({
              simIndex,
              authRoot,
              backupsRoot,
              isUnderReview: false,
              onRecoveryEvent: (ev) => {
                if (ev.tier === 'FAILED') {
                  fleetTelemetryBroadcaster.emitSessionRecovery({
                    simId: maskedPhone,
                    tier: 'FAILED',
                    detail: ev.detail,
                  });
                }
              },
            });
            if (restoreRes.status === 'QUARANTINED') {
              log.warn(`Canonical snapshot quarantined for ${sessionId} (${maskedPhone}); awaiting fresh pairing`);
              return;
            }
          }

          if (simIndex !== null) {
            await waitForAnyActivePairing();
          }

          const releaseProfileMutex = await sessionProfileMutex.acquire(sessionId);
          let res: Awaited<ReturnType<typeof sessionRecoveryService.bootWithVaultRecovery>>;
          try {
            await cleanStaleSingletonLocks(sessionDir);
            res = await sessionRecoveryService.bootWithVaultRecovery(
              sessionId,
              sessionDir,
              () => engine.initialize(),
            );
          } finally {
            releaseProfileMutex();
          }
          if (!res.ok) {
            log.error(`Failed initializing ${maskedPhone}: ${res.error}`);
            return;
          }

          if (
            !engine.isConnected() &&
            engine.getStatus() === WhatsAppEngineStatus.AUTHENTICATING &&
            !engine.getQRCode()
          ) {
            await waitForEngineSettlement(engine);
          }

          if (simIndex !== null && engine.isConnected()) {
            const snap = createCanonicalSimSnapshot({ simIndex, authRoot, backupsRoot, isUnderReview: false });
            if (snap.ok && snap.sha256) {
              await fleetRolePolicyService.updateSnapshotDigest(simIndex, snap.sha256).catch(() => undefined);
            }
          }
        })()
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
    } else if (
      !engine.isConnected() &&
      engine.getStatus() === WhatsAppEngineStatus.AUTHENTICATING &&
      !engine.getQRCode()
    ) {
      await waitForEngineSettlement(engine);
    }

    return {
      account: maskedPhone,
      displayName: account.displayName,
      simTier: account.simTier,
      status: engine.getStatus(),
      isConnected: engine.isConnected(),
      qrAvailable: Boolean(engine.getQRCode()),
    };
  }

  public async connectAllAccounts(accounts: PoolAccountConfig[], staggerMs = 2500) {
    const results: Array<{
      account: string;
      displayName: string;
      simTier: string;
      status: WhatsAppEngineStatus;
      isConnected: boolean;
      qrAvailable: boolean;
    }> = [];
    for (let i = 0; i < accounts.length; i++) {
      if (isAccountUnderReview(accounts[i])) {
        continue;
      }
      results.push(await this.connectAccount(accounts[i].phoneNumber));
      if (staggerMs > 0 && i < accounts.length - 1) {
        await new Promise((resolve) => setTimeout(resolve, staggerMs));
      }
    }
    return results;
  }

  public async shutdownAll(accounts: PoolAccountConfig[]) {
    for (const account of accounts) {
      if (isAccountUnderReview(account)) continue;
      const engine = this.getEngineForAccount(account);
      const wasConnected = engine.isConnected();
      if (wasConnected) {
        await engine.disconnect().catch(() => undefined);
      }
      const { simIndex, sessionId, authRoot, backupsRoot } = this.resolveAccountPaths(account);
      if (simIndex !== null) {
        const snap = createCanonicalSimSnapshot({
          simIndex,
          authRoot,
          backupsRoot,
          isUnderReview: false,
        });
        if (snap.ok && snap.sha256) {
          await fleetRolePolicyService.updateSnapshotDigest(simIndex, snap.sha256).catch(() => undefined);
        }
        fleetLifecycleTracker.recordStage(
          account.id,
          '7.GRACEFUL_SHUTDOWN',
          snap.ok ? 'OK' : 'WARN',
          snap.ok ? 'PERSIST_SNAPSHOT_AND_CLOSE' : `PERSIST_SNAPSHOT_AND_CLOSE:${snap.reason ?? 'SKIPPED'}`,
        );
      } else {
        const digits = toCanonicalDigits(account.phoneNumber);
        const legacyDir = path.resolve(LINDA_SESSIONS_PATH, `session-${digits}`);
        await sessionVaultService.createSnapshot(sessionId, legacyDir, 'latest').catch((err: unknown) => {
          const msg = err instanceof Error ? err.message : String(err);
          log.warn(`Pre-shutdown snapshot skipped for ${sessionId}: ${msg}`);
        });
        fleetLifecycleTracker.recordStage(account.id, '7.GRACEFUL_SHUTDOWN', 'OK', 'PERSIST_SNAPSHOT_AND_CLOSE');
      }
    }
    sessionVaultService.pruneQuarantine();
  }

  public getVaultHealth(accounts: PoolAccountConfig[]) {
    return accounts.map((account) => {
      const { sessionId } = this.resolveAccountPaths(account);
      const engine = this.getEngineForAccount(account);
      return {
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
    if (!account) throw new Error(`WhatsApp account "${maskMsisdnAeg043p(idOrPhone)}" not found in SIM pool`);
    await this.getEngineForAccount(account).disconnect();
    return { account: maskMsisdnAeg043p(account.phoneNumber), disconnected: true };
  }

  public async getAccountQr(idOrPhone: string) {
    const account = this.findAccount(idOrPhone);
    if (!account) throw new Error(`WhatsApp account "${maskMsisdnAeg043p(idOrPhone)}" not found in SIM pool`);
    const engine = this.getEngineForAccount(account);
    const maskedPhone = maskMsisdnAeg043p(account.phoneNumber);
    const rawQr = engine.getQRCode();
    if (!rawQr) {
      return {
        phoneNumber: maskedPhone,
        simTier: account.simTier,
        isConnected: engine.isConnected(),
        status: engine.getStatus(),
        qrCode: null,
        rawQr: null,
        message: engine.isConnected()
          ? 'Already paired and connected'
          : 'Initializing — retry in 2–5 seconds after calling connect',
      };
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
    if (!account) throw new Error(`WhatsApp account "${maskMsisdnAeg043p(idOrPhone)}" not found in SIM pool`);
    const maskedPhone = maskMsisdnAeg043p(account.phoneNumber);

    const { simIndex, sessionId, sessionDir, authRoot, backupsRoot } = this.resolveAccountPaths(account);
    const canonicalSimId = typeof simIndex === 'number' ? `sim-${simIndex}` : account.id;
    await whatsAppFleetPersistenceService
      .recordLifecycleEvent({
        simId: canonicalSimId,
        sessionId,
        eventType: 'BOOT',
        state: 'DISCONNECTED',
        authDirPath: sessionDir,
        reason: 'AUTO_REGISTER_ON_CONNECT',
      })
      .catch(() => undefined);
    if (isAccountUnderReview(account)) throw new SimUnderReviewError(maskedPhone);
    const lastReq = this.pairingCooldowns.get(account.phoneNumber) ?? 0;
    const elapsedMs = Date.now() - lastReq;
    if (elapsedMs < 60_000) {
      throw new Error(`Pairing code rate-limited for ${maskedPhone}. Retry in ${Math.ceil((60_000 - elapsedMs) / 1000)}s.`);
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

    const pairingCode = await engine.requestPairingCode(toCanonicalDigits(account.phoneNumber));
    this.pairingCooldowns.set(account.phoneNumber, Date.now());
    return {
      phoneNumber: maskedPhone,
      simTier: account.simTier,
      pairingCode,
      instructions: 'Open WhatsApp on phone → Linked Devices → Link with phone number → Enter code',
    };
  }
}
