import { evaluateRealTimeCoaching, routeLeadDynamically } from '../nina/ninaIntelligence.js';
import { executeLindaOutreachHelper } from './lindaCampaignExecutor.js';
import { handleInboundWhatsAppMessage } from './lindaInboundHandler.js';
import { getWhatsAppEngine, WhatsAppEngine } from './WhatsAppEngine.js';
import { MultiAccountSwitcherManager } from './linda-core/imported/src/accounts/MultiAccountSwitcherManager.js';
import { MultiSimAccountRotator } from './linda-core/imported/src/accounts/MultiSimAccountRotator.js';
import { PRIMARY_MASTER_PHONE } from './leasingSimOutreachFormula.js';
import {
  DH2_CLUSTERS,
  DH2_LANDLORD_TEMPLATES,
  routeInboundTenantViewingInquiry,
} from './dh2LandlordReplyVaultSync.js';
import {
  loadPoolAccountsConfig,
  normalizePhoneDigits,
  type PoolAccountConfig,
} from './lindaPoolAccountsConfig.js';
import {
  computeAntiBanDelayMs,
  type PoolAccountLiveStatus,
} from './lindaPoolTypes.js';
import {
  addPoolAccount,
  findPoolAccount,
  getHunterAccounts,
  getPrimaryPoolAccount,
} from './lindaPoolRegistry.js';
import {
  getPoolHeartbeatAlerts,
  getPoolTelemetrySnapshot,
  listPoolAccountsStatus,
} from './lindaPoolTelemetry.js';
import { LindaPoolConnectionManager } from './lindaPoolConnectionManager.js';
import { LINDA_SESSIONS_PATH, LINDA_HEADLESS } from '../../config/env.js';
import { createLogger } from '../../utils/logger.js';

export {
  DH2_CLUSTERS,
  DH2_LANDLORD_TEMPLATES,
  normalizePhoneDigits,
  computeAntiBanDelayMs,
  type PoolAccountConfig,
  type PoolAccountLiveStatus,
};

const log = createLogger('LindaMultiSimPool');

class LindaMultiSimPoolService {
  private readonly accounts: PoolAccountConfig[];
  private readonly switcher: MultiAccountSwitcherManager;
  private readonly rotator: MultiSimAccountRotator;
  private readonly attachedInbound = new Set<string>();
  private readonly simErrorCooldownUntil = new Map<string, number>();
  private readonly connectionManager: LindaPoolConnectionManager;

  constructor() {
    this.accounts = loadPoolAccountsConfig();
    this.switcher = new MultiAccountSwitcherManager(
      this.accounts.map((a) => ({ id: a.id, name: a.displayName, phone: a.phoneNumber, status: 'DISCONNECTED' }))
    );
    this.rotator = new MultiSimAccountRotator({ maxHourlySends: 18 });
    this.connectionManager = new LindaPoolConnectionManager(
      (idOrPhone) => this.findAccount(idOrPhone),
      (account) => this.getEngineForAccount(account)
    );
  }

  public findAccount(idOrPhone: string): PoolAccountConfig | undefined {
    return findPoolAccount(this.accounts, idOrPhone);
  }

  public getHunterPoolAccounts(): PoolAccountConfig[] {
    return getHunterAccounts(this.accounts);
  }

  public getPrimaryAccount(): PoolAccountConfig {
    return getPrimaryPoolAccount(this.accounts);
  }

  public addAccount(input: {
    phoneNumber: string;
    role?: 'master' | 'employee' | 'servant';
    displayName?: string;
    hourlyLimit?: number;
  }): PoolAccountConfig {
    return addPoolAccount(this.accounts, input);
  }

  public isSimInCooldown(phoneOrDigits: string, nowMs = Date.now()): boolean {
    const digits = normalizePhoneDigits(phoneOrDigits);
    const until = this.simErrorCooldownUntil.get(digits);
    if (!until) return false;
    if (nowMs >= until) {
      this.simErrorCooldownUntil.delete(digits);
      return false;
    }
    return true;
  }

  public markSimErrorCooldown(phoneOrDigits: string, durationMs = 5 * 60_000): void {
    const digits = normalizePhoneDigits(phoneOrDigits);
    this.simErrorCooldownUntil.set(digits, Date.now() + Math.max(1000, durationMs));
  }

  public clearSimErrorCooldown(phoneOrDigits: string): void {
    this.simErrorCooldownUntil.delete(normalizePhoneDigits(phoneOrDigits));
  }

  public getBestConnectedEngine(preferredAccount?: string): { account: PoolAccountConfig; engine: WhatsAppEngine } | null {
    const nowMs = Date.now();
    if (preferredAccount) {
      const matched = this.findAccount(preferredAccount);
      if (matched) {
        const eng = this.getEngineForAccount(matched);
        if (eng.isConnected() && !this.isSimInCooldown(matched.phoneNumber, nowMs)) {
          return { account: matched, engine: eng };
        }
      }
    }
    const primary = this.getPrimaryAccount();
    const primaryEng = this.getEngineForAccount(primary);
    if (primaryEng.isConnected() && !this.isSimInCooldown(primary.phoneNumber, nowMs)) {
      return { account: primary, engine: primaryEng };
    }
    for (const acc of this.accounts) {
      const eng = this.getEngineForAccount(acc);
      if (eng.isConnected() && !this.isSimInCooldown(acc.phoneNumber, nowMs)) {
        return { account: acc, engine: eng };
      }
    }
    // Fallback to any connected engine if all connected SIMs are in cooldown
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
          void this.handleInboundWhatsAppMessage(account, msg.from, msg.body, msg.senderPhone, msg.id).catch((err: unknown) =>
            log.warn('Inbound WhatsApp routing error', err)
          );
        }
      });
    }
    return engine;
  }

  private async handleInboundWhatsAppMessage(
    account: PoolAccountConfig,
    from: string,
    body: string,
    senderPhone?: string,
    msgId?: string
  ) {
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
    return listPoolAccountsStatus(this.accounts, this.switcher, this.rotator, (acc) => this.getEngineForAccount(acc));
  }

  public getPoolTelemetry() {
    return getPoolTelemetrySnapshot(this.listPoolAccounts(), this.switcher);
  }

  public switchActiveAccount(idOrPhone: string) {
    const account = this.findAccount(idOrPhone);
    if (!account) throw new Error(`WhatsApp account "${idOrPhone}" not found in 10-SIM pool`);
    return this.switcher.switchAccount(account.id);
  }

  public connectAccount(idOrPhone: string) {
    return this.connectionManager.connectAccount(idOrPhone);
  }

  public connectAllAccounts(staggerMs = 2500) {
    return this.connectionManager.connectAllAccounts(this.accounts, staggerMs);
  }

  public shutdownAll() {
    return this.connectionManager.shutdownAll(this.accounts);
  }

  public getVaultHealth() {
    return this.connectionManager.getVaultHealth(this.accounts);
  }

  public disconnectAccount(idOrPhone: string) {
    return this.connectionManager.disconnectAccount(idOrPhone);
  }

  public getAccountQr(idOrPhone: string) {
    return this.connectionManager.getAccountQr(idOrPhone);
  }

  public requestAccountPairingCode(idOrPhone: string) {
    return this.connectionManager.requestAccountPairingCode(idOrPhone);
  }

  public async dispatchRotatedOutreach(input: Parameters<typeof executeLindaOutreachHelper>[1]) {
    return executeLindaOutreachHelper(this, input);
  }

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
    return getPoolHeartbeatAlerts(this.accounts, (acc) => this.getEngineForAccount(acc), nowMs);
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
