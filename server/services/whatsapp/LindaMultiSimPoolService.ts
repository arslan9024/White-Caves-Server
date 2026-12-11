import { NinaLandlordCampaignService } from '../nina/ninaLandlordCampaignService.js';
import { evaluateRealTimeCoaching, routeLeadDynamically } from '../nina/ninaIntelligence.js';
import { executeLindaOutreachHelper } from './lindaCampaignExecutor.js';
import { handleInboundWhatsAppMessage } from './lindaInboundHandler.js';
import fs from 'node:fs';
import path from 'node:path';
import qrcode from 'qrcode';
import { getWhatsAppEngine, WhatsAppEngine, WhatsAppEngineStatus } from './WhatsAppEngine.js';
import { evaluateSimHeartbeat } from './simHeartbeatMonitor.fp.js';
import { MultiAccountSwitcherManager } from './linda-core/imported/src/accounts/MultiAccountSwitcherManager.js';
import { MultiSimAccountRotator } from './linda-core/imported/src/accounts/MultiSimAccountRotator.js';
import { gaussianDelay, isDubaiBusinessHours, isFridayPrayerPause, rotateTemplate } from './anti-ban/index.js';
import {
  computeSimWarmupPolicy, isPhoneSuppressed, scheduleHunter3TouchCadence,
} from './dh2OutreachGovernanceService.js';
import { PRIMARY_MASTER_PHONE } from './leasingSimOutreachFormula.js';
import {
  DH2_CLUSTERS, DH2_LANDLORD_TEMPLATES, processLandlordAvailabilityReply, routeInboundTenantViewingInquiry,
} from './dh2LandlordReplyVaultSync.js';
import {
  isPrimaryMasterAccount, loadPoolAccountsConfig, savePoolAccountsConfig, normalizePhoneDigits, type PoolAccountConfig,
} from './lindaPoolAccountsConfig.js';
export { DH2_CLUSTERS, DH2_LANDLORD_TEMPLATES, normalizePhoneDigits, type PoolAccountConfig };
import { sessionRecoveryService } from './recovery/sessionRecovery.service.js';
import { sessionVaultService } from './recovery/sessionVault.service.js';
import { LINDA_SESSIONS_PATH, LINDA_HEADLESS } from '../../config/env.js';
import { getSocketServer } from '../socketServer.js';
import { createLogger } from '../../utils/logger.js';

const log = createLogger('LindaMultiSimPool');

export interface PoolAccountLiveStatus extends PoolAccountConfig {
  digits: string; engineStatus: WhatsAppEngineStatus; isConnected: boolean; isActive: boolean;
  qrAvailable: boolean; sessionDirExists: boolean; hourlySent: number; hourlyRemaining: number;
  messagesSent: number; messagesReceived: number;
}

export const computeAntiBanDelayMs = (): number => Math.min(240_000, Math.max(110_000, gaussianDelay(150_000, 30_000)));

class LindaMultiSimPoolService {
  private readonly accounts: PoolAccountConfig[];
  private readonly switcher: MultiAccountSwitcherManager;
  private readonly rotator: MultiSimAccountRotator;
  private readonly attachedInbound = new Set<string>();
  private readonly simErrorCooldownUntil = new Map<string, number>();

  constructor() {
    this.accounts = loadPoolAccountsConfig();
    this.switcher = new MultiAccountSwitcherManager(
      this.accounts.map((a: any) => ({ id: a.id, name: a.displayName, phone: a.phoneNumber, status: 'DISCONNECTED' }))
    );
    this.rotator = new MultiSimAccountRotator({ maxHourlySends: 18 });
  }

  public findAccount(idOrPhone: string): PoolAccountConfig | undefined {
    const clean = normalizePhoneDigits(idOrPhone);
    return this.accounts.find(
      (a: any) => a.id === idOrPhone || a.phoneNumber === idOrPhone || normalizePhoneDigits(a.phoneNumber) === clean
    );
  }

  public getHunterPoolAccounts(): PoolAccountConfig[] {
    return this.accounts.filter((a: any) => !isPrimaryMasterAccount(a));
  }

  public getPrimaryAccount(): PoolAccountConfig {
    return this.accounts.find((a: any) => isPrimaryMasterAccount(a)) || this.accounts[0];
  }

  public addAccount(input: {
    phoneNumber: string;
    role?: 'master' | 'employee' | 'servant';
    displayName?: string;
    hourlyLimit?: number;
  }): PoolAccountConfig {
    const cleanPhone = normalizePhoneDigits(input.phoneNumber);
    if (!cleanPhone || cleanPhone.length < 9) {
      throw new Error(`Invalid phone number: ${input.phoneNumber}`);
    }
    const fullPhone = cleanPhone.startsWith('971') ? `+${cleanPhone}` : `+971${cleanPhone.replace(/^0+/, '')}`;
    const cleanFullDigits = normalizePhoneDigits(fullPhone);

    const existing = this.findAccount(cleanFullDigits);
    if (existing) {
      if (input.role) existing.role = input.role;
      if (input.displayName) existing.displayName = input.displayName;
      savePoolAccountsConfig(this.accounts);
      return existing;
    }

    const role = input.role || 'master';
    const isMaster = role === 'master';
    const nextIdx = this.accounts.length + 1;
    const rolePrefix = isMaster ? 'master' : role === 'employee' ? 'emp' : 'sim';
    const id = `${rolePrefix}-${String(nextIdx).padStart(2, '0')}`;
    const newAccount: PoolAccountConfig = {
      id,
      phoneNumber: fullPhone,
      sessionId: `session-${cleanFullDigits}`,
      displayName: input.displayName || `${isMaster ? 'Master' : role === 'employee' ? 'Employee' : 'Hunter'} (+${cleanFullDigits})`,
      role,
      simTier: isMaster ? 'PRIMARY_MASTER_CLOSER' : 'HUNTER_OUTREACH',
      hourlyLimit: input.hourlyLimit || (isMaster ? 25 : 18),
    };

    this.accounts.push(newAccount);
    savePoolAccountsConfig(this.accounts);
    return newAccount;
  }

  public getBestConnectedEngine(preferredAccount?: string): { account: PoolAccountConfig; engine: WhatsAppEngine } | null {
    if (preferredAccount) {
      const matched = this.findAccount(preferredAccount);
      if (matched) {
        const eng = this.getEngineForAccount(matched);
        if (eng.isConnected()) return { account: matched, engine: eng };
      }
    }
    const primary = this.getPrimaryAccount();
    const primaryEng = this.getEngineForAccount(primary);
    if (primaryEng.isConnected()) return { account: primary, engine: primaryEng };
    for (const acc of this.accounts) {
      const eng = this.getEngineForAccount(acc);
      if (eng.isConnected()) return { account: acc, engine: eng };
    }
    return null;
  }

  public getEngineForAccount(account: PoolAccountConfig): WhatsAppEngine {
    const digits = normalizePhoneDigits(account.phoneNumber);
    const engine = getWhatsAppEngine(digits, {
      sessionPath: process.env.LINDA_SESSIONS_PATH || LINDA_SESSIONS_PATH || './.linda-sessions',
      headless: process.env.LINDA_HEADLESS !== 'false' && LINDA_HEADLESS,
      autoRestart: true,
    });
    if (!this.attachedInbound.has(digits)) {
      this.attachedInbound.add(digits);
      engine.on('message', (msg: { id?: string; from?: string; body?: string; isFromMe?: boolean; senderPhone?: string }) => {
        if (!msg.isFromMe && msg.from && msg.body) {
          void this.handleInboundWhatsAppMessage(account, msg.from, msg.body, msg.senderPhone, msg.id).catch((err: any) =>
            log.warn('Inbound WhatsApp routing error', err)
          );
        }
      });
    }
    return engine;
  }

  private async handleInboundWhatsAppMessage(account: any, from: string, body: string, senderPhone?: string, msgId?: string) {
    const coaching = evaluateRealTimeCoaching({
      leadId: from,
      currentAgentRole: 'CAMPAIGN_RUNNER',
      estimatedDealValueAed: 120_000,
      microIntentScore: 65,
      unresolvedObjectionCount: 0,
    });
    if (coaching.action !== 'OBSERVE_SILENTLY') {
      log.warn(`[Nina Coaching] ${coaching.action} for ${from}: ${coaching.silentPrompt ?? coaching.reason}`);
    }
    return handleInboundWhatsAppMessage.call(this, account, from, body, senderPhone, msgId);
  }
  public listPoolAccounts(): PoolAccountLiveStatus[] {
    const active = this.switcher.getActiveAccount();
    const sessionsBase = path.resolve(process.cwd(), process.env.LINDA_SESSIONS_PATH || LINDA_SESSIONS_PATH || './.linda-sessions');
    return this.accounts.map((account: any) => {
      const digits = normalizePhoneDigits(account.phoneNumber);
      const engine = this.getEngineForAccount(account);
      const stats = engine.getStats();
      const hourlySent = this.rotator.getHourlyCount(account.phoneNumber);
      const sessionDirExists = fs.existsSync(path.join(sessionsBase, `session-${digits}`));
      return {
        ...account,
        digits,
        engineStatus: stats.status, isConnected: stats.isConnected, isActive: active?.id === account.id,
        qrAvailable: Boolean(engine.getQRCode()), sessionDirExists, hourlySent,
        hourlyRemaining: Math.max(0, account.hourlyLimit - hourlySent),
        messagesSent: stats.messagesSent, messagesReceived: stats.messagesReceived,
      };
    });
  }

  public getPoolTelemetry() {
    const accounts = this.listPoolAccounts();
    const hunters = accounts.filter((a: any) => !isPrimaryMasterAccount(a));
    const totalHunterHourlyCapacity = hunters.reduce((sum: any, a: any) => sum + a.hourlyLimit, 0);
    const totalHunterHourlyUsed = hunters.reduce((sum: any, a: any) => sum + a.hourlySent, 0);
    return {
      poolSize: accounts.length, hunterPoolSize: hunters.length, primaryMasterPhone: PRIMARY_MASTER_PHONE,
      primaryMasterProtectedFromColdOutreach: true, connectedCount: accounts.filter((a: any) => a.isConnected).length,
      connectedHunterCount: hunters.filter((a: any) => a.isConnected).length, activeAccount: this.switcher.getActiveAccount(),
      antiBanPolicy: {
        pacingRangeSeconds: [35, 65], distribution: 'gaussian', perSimHourlyCap: 18,
        totalHourlyCapacity: totalHunterHourlyCapacity, totalHourlyUsed: totalHunterHourlyUsed,
        totalHourlyRemaining: Math.max(0, totalHunterHourlyCapacity - totalHunterHourlyUsed),
        dubaiBusinessHoursActive: isDubaiBusinessHours(), fridayPrayerPauseActive: isFridayPrayerPause(),
      },
      accounts, timestamp: new Date().toISOString(),
    };
  }

  public switchActiveAccount(idOrPhone: string) {
    const account = this.findAccount(idOrPhone);
    if (!account) throw new Error(`WhatsApp account "${idOrPhone}" not found in 10-SIM pool`);
    return this.switcher.switchAccount(account.id);
  }

  private readonly connectInFlight = new Map<string, Promise<void>>();

  public async connectAccount(idOrPhone: string) {
    const account = this.findAccount(idOrPhone);
    if (!account) throw new Error(`WhatsApp account "${idOrPhone}" not found in 10-SIM pool`);
    const engine = this.getEngineForAccount(account);
    if (!engine.isConnected() && engine.getStatus() !== WhatsAppEngineStatus.AUTHENTICATING) {
      const digits = normalizePhoneDigits(account.phoneNumber);
      const sessionDir = path.resolve(LINDA_SESSIONS_PATH, `session-${digits}`);
      const sessionId = account.sessionId || `session-${digits}`;
      if (!this.connectInFlight.has(sessionId)) {
        const bootPromise = sessionRecoveryService.bootWithVaultRecovery(sessionId, sessionDir, () => engine.initialize())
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
      account: account.phoneNumber, displayName: account.displayName, simTier: account.simTier,
      status: engine.getStatus(), isConnected: engine.isConnected(), qrAvailable: Boolean(engine.getQRCode()),
    };
  }

  public async connectAllAccounts(staggerMs = 2500) {
    const results: any[] = [];
    for (let i = 0; i < this.accounts.length; i++) {
      results.push(await this.connectAccount(this.accounts[i].phoneNumber));
      if (staggerMs > 0 && i < this.accounts.length - 1) {
        await new Promise((resolve) => setTimeout(resolve, staggerMs));
      }
    }
    return results;
  }

  public async shutdownAll() {
    for (const account of this.accounts) {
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

  public getVaultHealth() {
    return this.accounts.map((account) => {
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
        message: engine.isConnected() ? 'Already paired and connected' : 'Initializing — retry in 2–5 seconds after calling connect',
      };
    }
    const qrCode = await qrcode.toDataURL(rawQr, { margin: 2, scale: 6 });
    return { phoneNumber: account.phoneNumber, simTier: account.simTier, isConnected: false, status: engine.getStatus(), qrCode, rawQr };
  }

  private readonly pairingCooldowns = new Map<string, number>();

  public async requestAccountPairingCode(idOrPhone: string) {
    const account = this.findAccount(idOrPhone);
    if (!account) throw new Error(`WhatsApp account "${idOrPhone}" not found in 10-SIM pool`);
    const lastReq = this.pairingCooldowns.get(account.phoneNumber) ?? 0;
    const elapsedMs = Date.now() - lastReq;
    if (elapsedMs < 60_000) {
      const waitSec = Math.ceil((60_000 - elapsedMs) / 1000);
      throw new Error(`Pairing code rate-limited for ${account.phoneNumber}. Retry in ${waitSec}s.`);
    }
    this.pairingCooldowns.set(account.phoneNumber, Date.now());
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
    // If the engine is in DISCONNECTED, ERROR, RECONNECTING, or stuck in AUTHENTICATING with no active QR,
    // ensure any stale session lock / half-initialized chromium page is cleaned up before re-requesting code
    if (
      status === WhatsAppEngineStatus.DISCONNECTED ||
      status === WhatsAppEngineStatus.ERROR ||
      status === WhatsAppEngineStatus.RECONNECTING ||
      (status === WhatsAppEngineStatus.AUTHENTICATING && !engine.getQRCode())
    ) {
      await engine.disconnect().catch(() => {});
    }

    const pairingCode = await engine.requestPairingCode(normalizePhoneDigits(account.phoneNumber));
    return {
      phoneNumber: account.phoneNumber,
      simTier: account.simTier,
      pairingCode,
      instructions: 'Open WhatsApp on phone → Linked Devices → Link with phone number → Enter code',
    };
  }

  /**
   * Mission 1 Cold Landlord Outreach — HARD-EXCLUDES Primary Master (+971505760056).
   * Rotates exclusively across the 9 Hunter Outreach SIMs with 35–65s Gaussian jitter & 18/hr cap.
   */
  public async dispatchRotatedOutreach(input: Parameters<typeof executeLindaOutreachHelper>[1]) { return executeLindaOutreachHelper(this, input); }

  public async routeInboundTenantToViewing(input: {
    fromPhone: string;
    message: string;
    tenantName?: string;
    receivedOnLine?: string;
    preferredDate?: string;
  }) {
    const routing = routeLeadDynamically({
      leadId: input.fromPhone,
      currentRole: 'CAMPAIGN_RUNNER',
      dealType: 'LEASE',
      estimatedDealValueAed: 120_000,
      microIntentScore: 70,
    });
    const baseResult = await routeInboundTenantViewingInquiry({
      ...input,
      primaryMasterPhone: PRIMARY_MASTER_PHONE,
    });
    return { ...baseResult, ninaRouting: routing };
  }

  public getHeartbeatAlerts(nowMs = Date.now()) {
    return this.accounts.map((acc) => {
      const eng = this.getEngineForAccount(acc);
      const isConnected = eng ? eng.isConnected() : false;
      return evaluateSimHeartbeat(acc.id, acc.phoneNumber, isConnected, nowMs);
    });
  }
}

export const lindaMultiSimPool = new LindaMultiSimPoolService();
export default lindaMultiSimPool;

process.once('SIGTERM', () => {
  void lindaMultiSimPool.shutdownAll();
});
process.once('SIGINT', () => {
  void lindaMultiSimPool.shutdownAll();
});


