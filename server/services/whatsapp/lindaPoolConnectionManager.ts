import path from 'node:path';
import qrcode from 'qrcode';
import { WhatsAppEngineStatus, type WhatsAppEngine } from './WhatsAppEngine.js';
import { normalizePhoneDigits, type PoolAccountConfig } from './lindaPoolAccountsConfig.js';
import { sessionRecoveryService } from './recovery/sessionRecovery.service.js';
import { sessionVaultService } from './recovery/sessionVault.service.js';
import { verifyAuthBackupSnapshot } from './recovery/authBackupVerifier.fp.js';
import { LINDA_SESSIONS_PATH } from '../../config/env.js';
import { createLogger } from '../../utils/logger.js';

const log = createLogger('LindaPoolConnection');

export type AccountFinder = (idOrPhone: string) => PoolAccountConfig | undefined;
export type EngineGetter = (account: PoolAccountConfig) => WhatsAppEngine;

export class LindaPoolConnectionManager {
  private readonly connectInFlight = new Map<string, Promise<void>>();
  private readonly pairingCooldowns = new Map<string, number>();

  constructor(
    private readonly findAccount: AccountFinder,
    private readonly getEngineForAccount: EngineGetter
  ) {}

  public async connectAccount(idOrPhone: string) {
    const account = this.findAccount(idOrPhone);
    if (!account) throw new Error(`WhatsApp account "${idOrPhone}" not found in 10-SIM pool`);
    const engine = this.getEngineForAccount(account);

    if (!engine.isConnected() && engine.getStatus() !== WhatsAppEngineStatus.AUTHENTICATING) {
      const digits = normalizePhoneDigits(account.phoneNumber);
      const sessionDir = path.resolve(LINDA_SESSIONS_PATH, `session-${digits}`);
      const sessionId = account.sessionId || `session-${digits}`;
      const backupCheck = verifyAuthBackupSnapshot(sessionId);
      if (!backupCheck.exists) {
        log.warn(`Auth backup snapshot missing for ${sessionId}; boot will rely on live session or QR`);
      }
      if (!this.connectInFlight.has(sessionId)) {
        const bootPromise = sessionRecoveryService
          .bootWithVaultRecovery(sessionId, sessionDir, () => engine.initialize())
          .then(async (res) => {
            if (!res.ok) {
              log.error(`Failed initializing ${account.phoneNumber}: ${res.error}`);
              return;
            }
            try {
              const status = sessionVaultService.getVaultStatus(sessionId);
              if (!status.hasGolden && engine.isConnected()) {
                await sessionVaultService.createSnapshot(sessionId, sessionDir, 'golden');
              }
              await sessionVaultService.createSnapshot(sessionId, sessionDir, 'latest');
            } catch (snapErr) {
              const msg = snapErr instanceof Error ? snapErr.message : String(snapErr);
              log.warn(`Post-boot snapshot skipped for ${sessionId}: ${msg}`);
            }
          })
          .catch((err: unknown) => log.error(`Failed initializing ${account.phoneNumber}:`, err))
          .finally(() => {
            this.connectInFlight.delete(sessionId);
          });
        this.connectInFlight.set(sessionId, bootPromise);
      }
    }

    return {
      account: account.phoneNumber,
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
      results.push(await this.connectAccount(accounts[i].phoneNumber));
      if (staggerMs > 0 && i < accounts.length - 1) {
        await new Promise((resolve) => setTimeout(resolve, staggerMs));
      }
    }
    return results;
  }

  public async shutdownAll(accounts: PoolAccountConfig[]) {
    for (const account of accounts) {
      const engine = this.getEngineForAccount(account);
      if (engine.isConnected()) {
        await engine.disconnect().catch(() => undefined);
      }
      const digits = normalizePhoneDigits(account.phoneNumber);
      const sessionDir = path.resolve(LINDA_SESSIONS_PATH, `session-${digits}`);
      const sessionId = account.sessionId || `session-${digits}`;
      await sessionVaultService.createSnapshot(sessionId, sessionDir, 'latest').catch((err: unknown) => {
        const msg = err instanceof Error ? err.message : String(err);
        log.warn(`Pre-shutdown snapshot skipped for ${sessionId}: ${msg}`);
      });
    }
    sessionVaultService.pruneQuarantine();
  }

  public getVaultHealth(accounts: PoolAccountConfig[]) {
    return accounts.map((account) => {
      const digits = normalizePhoneDigits(account.phoneNumber);
      const sessionId = account.sessionId || `session-${digits}`;
      const engine = this.getEngineForAccount(account);
      return {
        sessionId,
        phoneNumber: account.phoneNumber,
        simTier: account.simTier,
        isConnected: engine.isConnected(),
        status: engine.getStatus(),
        vault: sessionVaultService.getVaultStatus(sessionId),
      };
    });
  }

  public async disconnectAccount(idOrPhone: string) {
    const account = this.findAccount(idOrPhone);
    if (!account) throw new Error(`WhatsApp account "${idOrPhone}" not found in 10-SIM pool`);
    await this.getEngineForAccount(account).disconnect();
    return { account: account.phoneNumber, disconnected: true };
  }

  public async getAccountQr(idOrPhone: string) {
    const account = this.findAccount(idOrPhone);
    if (!account) throw new Error(`WhatsApp account "${idOrPhone}" not found in 10-SIM pool`);
    const engine = this.getEngineForAccount(account);
    const rawQr = engine.getQRCode();
    if (!rawQr) {
      return {
        phoneNumber: account.phoneNumber,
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
      phoneNumber: account.phoneNumber,
      simTier: account.simTier,
      isConnected: false,
      status: engine.getStatus(),
      qrCode,
      rawQr,
    };
  }

  public async requestAccountPairingCode(idOrPhone: string) {
    const account = this.findAccount(idOrPhone);
    if (!account) throw new Error(`WhatsApp account "${idOrPhone}" not found in 10-SIM pool`);
    const lastReq = this.pairingCooldowns.get(account.phoneNumber) ?? 0;
    const elapsedMs = Date.now() - lastReq;
    if (elapsedMs < 60_000) {
      const waitSec = Math.ceil((60_000 - elapsedMs) / 1000);
      throw new Error(`Pairing code rate-limited for ${account.phoneNumber}. Retry in ${waitSec}s.`);
    }
    const engine = this.getEngineForAccount(account);

    if (engine.isConnected()) {
      return {
        phoneNumber: account.phoneNumber,
        simTier: account.simTier,
        pairingCode: '',
        instructions: 'Device is already connected and active.',
      };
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

    const pairingCode = await engine.requestPairingCode(normalizePhoneDigits(account.phoneNumber));
    this.pairingCooldowns.set(account.phoneNumber, Date.now());
    return {
      phoneNumber: account.phoneNumber,
      simTier: account.simTier,
      pairingCode,
      instructions: 'Open WhatsApp on phone → Linked Devices → Link with phone number → Enter code',
    };
  }
}
