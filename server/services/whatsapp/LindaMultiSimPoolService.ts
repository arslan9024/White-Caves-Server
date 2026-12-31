import { evaluateRealTimeCoaching, routeLeadDynamically } from '../nina/ninaIntelligence.js';
import { NinaService } from '../NinaService.js';
import { isProcessableLeadMessage } from './whatsappJidGuard.fp.js';
import { executeLindaOutreachHelper } from './lindaCampaignExecutor.js';
import { handleInboundWhatsAppMessage } from './lindaInboundHandler.js';
import { resolveMdDirectChatRoute } from './mdDirectChat.fp.js';
import { getWhatsAppEngine, WhatsAppEngine } from './WhatsAppEngine.js';
import { MultiAccountSwitcherManager } from './linda-core/imported/src/accounts/MultiAccountSwitcherManager.js';
import { MultiSimAccountRotator } from './linda-core/imported/src/accounts/MultiSimAccountRotator.js';
import { simFleetOrchestrator } from './fleet/simFleetOrchestrator.service.js';
import { PRIMARY_MASTER_PHONE } from './leasingSimOutreachFormula.js';
import { simRateGovernor } from './simRateGovernor.service.js';
import { simRateLimitStoreService } from './guards/simRateLimitStore.service.js';
import { multiSimRotatorService } from './pool/multiSimRotator.service.js';
import type { SimAccountTier } from './antiBanPacing.fp.js';
import { DH2_CLUSTERS, DH2_LANDLORD_TEMPLATES, routeInboundTenantViewingInquiry } from './dh2LandlordReplyVaultSync.js';
import { isPrimaryMasterAccount, loadPoolAccountsConfig, normalizePhoneDigits, savePoolAccountsConfig, type PoolAccountConfig } from './lindaPoolAccountsConfig.js';
import { computeAntiBanDelayMs, type PoolAccountLiveStatus } from './lindaPoolTypes.js';
import { addPoolAccount, findPoolAccount, getHunterAccounts, getPrimaryPoolAccount } from './lindaPoolRegistry.js';
import { getPoolHeartbeatAlerts, getPoolTelemetrySnapshot, listPoolAccountsStatus } from './lindaPoolTelemetry.js';
import { LindaPoolConnectionManager } from './lindaPoolConnectionManager.js';
import { clearSimErrorCooldown as clearCooldownEntry, isSimInCooldown as checkSimCooldown, markSimErrorCooldown as markCooldownEntry, selectBestConnectedEngine } from './lindaPoolCooldown.fp.js';
import {
  isReservedUnderReviewDigits,
  isSovereignMasterPhone,
  isValidPhoneDigits,
  maskMsisdnAeg043p,
  normalizePhoneDigits as normalizeCanonicalPhoneDigits,
} from './fleet/fleetCanonicalIndex.fp.js';
import { fleetRolePolicyService } from './fleet/fleetRolePolicy.service.js';
import { CANONICAL_AUTH_ROOT_DIR } from './fleet/fleetRoles.constants.js';
import { isSimUnderReview } from './fleet/fleetTelemetryPayload.fp.js';
import { LINDA_SESSIONS_PATH, LINDA_HEADLESS } from '../../config/env.js';
import { createLogger } from '../../utils/logger.js';
import { FLEET_MASTER_PHONE_DIGITS, FLEET_MASTER_SESSION_ID } from './fleet.constants.js';
import {
  POOL_COACHING_LOG_COOLDOWN_MS,
  POOL_MAX_HOURLY_SENDS,
} from './lindaMultiSimPool.constants.js';
import { mapPoolStatusToFleetState } from './fleetLifecycleCodec.fp.js';

export { DH2_CLUSTERS, DH2_LANDLORD_TEMPLATES, normalizePhoneDigits, computeAntiBanDelayMs, mapPoolStatusToFleetState, type PoolAccountConfig, type PoolAccountLiveStatus };

const log = createLogger('LindaMultiSimPool');

class LindaMultiSimPoolService {
  private readonly accounts: PoolAccountConfig[];
  private readonly switcher: MultiAccountSwitcherManager;
  private readonly rotator: MultiSimAccountRotator;
  private readonly attachedInbound = new Set<string>();
  private readonly simErrorCooldownUntil = new Map<string, number>();
  private readonly connectionManager: LindaPoolConnectionManager;
  private readonly coachingLogCooldownMs = POOL_COACHING_LOG_COOLDOWN_MS;
  private readonly coachingLogCooldownMap = new Map<string, number>();

  constructor() {
    this.accounts = loadPoolAccountsConfig();
    this.switcher = new MultiAccountSwitcherManager(
      this.accounts.map((a) => ({ id: a.id, name: a.displayName, phone: a.phoneNumber, status: 'DISCONNECTED' })),
    );
    this.rotator = new MultiSimAccountRotator({ maxHourlySends: POOL_MAX_HOURLY_SENDS });
    for (const acc of this.accounts) {
      const slotIdx = this.accounts.findIndex((item) => item.id === acc.id);
      multiSimRotatorService.syncPoolAccount({
        phoneDigits: normalizePhoneDigits(acc.phoneNumber) || acc.id,
        slotIndex: slotIdx >= 0 ? slotIdx : 0,
        status: 'DISCONNECTED',
        sendsThisHour: 0,
        hourlyLimit: POOL_MAX_HOURLY_SENDS,
        inFlightSends: 0,
      } as unknown as Parameters<typeof multiSimRotatorService.syncPoolAccount>[0]);
    }
    this.connectionManager = new LindaPoolConnectionManager(
      (idOrPhone) => this.findAccount(idOrPhone),
      (account) => this.getEngineForAccount(account),
    );
  }

  public findAccount(idOrPhone: string): PoolAccountConfig | undefined {
    const direct = findPoolAccount(this.accounts, idOrPhone);
    if (direct) return direct;
    if (isSovereignMasterPhone(idOrPhone)) {
      return this.accounts.find((a) => isPrimaryMasterAccount(a));
    }
    const canonical = normalizeCanonicalPhoneDigits(idOrPhone);
    if (canonical) {
      const byDigits = this.accounts.find((a) => normalizePhoneDigits(a.phoneNumber) === canonical);
      if (byDigits) return byDigits;
    }
    const trimmed = String(idOrPhone ?? '').trim();
    if (trimmed.startsWith('***')) {
      const suffix = trimmed.slice(3);
      return this.accounts.find((a) => normalizePhoneDigits(a.phoneNumber).endsWith(suffix));
    }
    return undefined;
  }

  public upsertPoolAccount(account: PoolAccountConfig): void {
    const digits = normalizePhoneDigits(account.phoneNumber);
    const idx = this.accounts.findIndex(
      (a) => a.id === account.id || (digits && normalizePhoneDigits(a.phoneNumber) === digits),
    );
    if (idx >= 0) this.accounts[idx] = account;
    else this.accounts.push(account);
    this.switcher.registerAccount({
      id: account.id,
      name: account.displayName,
      phone: account.phoneNumber,
      status: 'DISCONNECTED',
    });
    savePoolAccountsConfig(this.accounts);
  }

  public removePoolAccount(phoneIdentifier: string): void {
    if (isSovereignMasterPhone(phoneIdentifier)) return;
    const raw = String(phoneIdentifier ?? '').trim();
    const targetDigits = normalizeCanonicalPhoneDigits(raw) ?? normalizePhoneDigits(raw);
    if (targetDigits === FLEET_MASTER_PHONE_DIGITS) return;
    for (let i = this.accounts.length - 1; i >= 0; i--) {
      const acc = this.accounts[i];
      if (isPrimaryMasterAccount(acc)) continue;
      const accDigits = normalizePhoneDigits(acc.phoneNumber);
      if ((targetDigits && accDigits === targetDigits) || acc.id === raw || acc.sessionId === raw) {
        this.accounts.splice(i, 1);
      }
    }
    savePoolAccountsConfig(this.accounts);
  }

  public getHunterPoolAccounts(): PoolAccountConfig[] { return getHunterAccounts(this.accounts); }
  public getPrimaryAccount(): PoolAccountConfig { return getPrimaryPoolAccount(this.accounts); }

  public getClient(sessionIdOrPhone: string): { info?: unknown; getState?: () => Promise<string> } | null {
    const normalized =
      sessionIdOrPhone === FLEET_MASTER_SESSION_ID
        ? FLEET_MASTER_PHONE_DIGITS
        : sessionIdOrPhone.replace(/^session-/, '');
    const acc = this.findAccount(normalized) ?? this.findAccount(sessionIdOrPhone);
    if (!acc) return null;
    const engine = this.getEngineForAccount(acc);
    if (!engine) return null;
    const status = engine.getStatus();
    if (status !== 'READY') return null;
    return {
      info: { wid: { user: acc.phoneNumber } },
      getState: async () => 'CONNECTED',
    };
  }

  public addAccount(input: { phoneNumber: string; role?: 'master' | 'employee' | 'servant'; displayName?: string; hourlyLimit?: number }): PoolAccountConfig {
    const added = addPoolAccount(this.accounts, input);
    const phoneDigits = normalizePhoneDigits(added.phoneNumber);
    void fleetRolePolicyService.registerPairedSim({ phoneDigits, rawPhone: phoneDigits, displayName: added.displayName }).catch(() => undefined);
    return added;
  }

  public isSimInCooldown(phoneOrDigits: string, nowMs = Date.now()): boolean { return checkSimCooldown(this.simErrorCooldownUntil, phoneOrDigits, nowMs); }
  public markSimErrorCooldown(phoneOrDigits: string, durationMs = 5 * 60_000): void {
    markCooldownEntry(this.simErrorCooldownUntil, phoneOrDigits, durationMs);
    simRateLimitStoreService.setCooldownUntil(phoneOrDigits, Date.now() + durationMs);
  }
  public clearSimErrorCooldown(phoneOrDigits: string): void {
    clearCooldownEntry(this.simErrorCooldownUntil, phoneOrDigits);
    simRateLimitStoreService.setCooldownUntil(phoneOrDigits, 0);
  }

  public getBestConnectedEngine(preferredAccount?: string): { account: PoolAccountConfig; engine: WhatsAppEngine } | null {
    return selectBestConnectedEngine({
      accounts: this.accounts,
      primaryAccount: this.getPrimaryAccount(),
      preferredAccount,
      findAccount: (idOrPhone) => this.findAccount(idOrPhone),
      getEngine: (acc) => this.getEngineForAccount(acc),
      cooldownMap: this.simErrorCooldownUntil,
      getHourlyUsed: (phone) => this.rotator.getHourlyCount(phone),
    });
  }

  private resolveEngineIdentity(account: PoolAccountConfig): { clientId: string; sessionPath: string; digits: string; isUnderReview: boolean } {
    const digits = normalizeCanonicalPhoneDigits(account.phoneNumber) ?? normalizePhoneDigits(account.phoneNumber);
    const isUnderReview = isReservedUnderReviewDigits(digits) || isSimUnderReview(digits) || fleetRolePolicyService.isSimUnderReviewSync(digits || account.id);
    if (isValidPhoneDigits(digits)) {
      return { clientId: digits, sessionPath: process.env.WWEBJS_AUTH_ROOT || CANONICAL_AUTH_ROOT_DIR, digits, isUnderReview };
    }
    return { clientId: digits || account.id, sessionPath: process.env.LINDA_SESSIONS_PATH || LINDA_SESSIONS_PATH || './.wwebjs_auth', digits, isUnderReview };
  }

  public getEngineForAccount(account: PoolAccountConfig): WhatsAppEngine {
    const { clientId, sessionPath, digits, isUnderReview } = this.resolveEngineIdentity(account);
    const engine = getWhatsAppEngine(clientId, {
      sessionPath,
      headless: process.env.LINDA_HEADLESS !== 'false' && LINDA_HEADLESS,
      autoRestart: !isUnderReview,
      ...(isUnderReview ? { maxReconnectAttempts: 0 } : {}),
    });
    const listenerKey = clientId || digits;
    if (!this.attachedInbound.has(listenerKey)) {
      this.attachedInbound.add(listenerKey);
      engine.on('message_sent', () => simFleetOrchestrator.markSent(digits || clientId));
      engine.on('message_ack', () => simFleetOrchestrator.markAck(digits || clientId));
      engine.on('message_error', (err: unknown) => simFleetOrchestrator.markFailure(digits || clientId, err instanceof Error ? err.message : String(err ?? 'SEND_ERROR')));
      engine.on('message', (msg: { id?: string; from?: string; body?: string; isFromMe?: boolean; isStatus?: boolean; senderPhone?: string }) => {
        if (!isProcessableLeadMessage({ from: msg.from, isStatus: msg.isStatus, fromMe: msg.isFromMe })) return;
        if (msg.from && msg.body) {
          void this.handleInboundWhatsAppMessage(account, msg.from, msg.body, msg.senderPhone, msg.id).catch((err: unknown) => log.warn('Inbound WhatsApp routing error', err));
        }
      });
    }
    return engine;
  }

  private async handleInboundWhatsAppMessage(account: PoolAccountConfig, from: string, body: string, senderPhone?: string, msgId?: string) {
    if (!isProcessableLeadMessage({ from })) return;
    const senderDigits = (senderPhone || from).replace(/\D/g, '');
    const MASTER_DIRECT_CHAT_SUFFIXES = ['505760056', '563616136', '589969886'];
    if (MASTER_DIRECT_CHAT_SUFFIXES.some((suffix) => senderDigits.endsWith(suffix))) {
      log.info(`[MD Direct Chat] Authorized Master message from ${maskMsisdnAeg043p(from)} -> ${account.displayName}`);
      const engine = this.getEngineForAccount(account);
      if (engine) {
        let replyText = `Hi Arslan, Linda & Nina here on ${account.displayName}. Received: "${body.slice(0, 120)}"`;
        try {
          const ninaResult = await NinaService.process({
            message: body,
            from: senderPhone || from,
            senderName: 'Arslan Malik (MD)',
          });
          if (ninaResult.replyMessage) {
            replyText = ninaResult.replyMessage;
          }
        } catch (ninaErr: unknown) {
          log.warn('[MD Direct Chat] NinaService fallback used:', ninaErr);
        }
        await engine.sendMessage(from, replyText);
      }
      return { ok: true, status: 'MD_DIRECT_REPLY_SENT', from, accountId: account.id };
    }
    const coaching = evaluateRealTimeCoaching({ leadId: from, currentAgentRole: 'CAMPAIGN_RUNNER', estimatedDealValueAed: 120_000, microIntentScore: 65, unresolvedObjectionCount: 0 });
    if (coaching.action !== 'OBSERVE_SILENTLY') {
      const dedupeKey = `${from}:${coaching.action}`;
      const nowMs = Date.now();
      if (nowMs - (this.coachingLogCooldownMap.get(dedupeKey) || 0) >= this.coachingLogCooldownMs) {
        this.coachingLogCooldownMap.set(dedupeKey, nowMs);
        log.warn(`[Nina Coaching] ${coaching.action} for ${maskMsisdnAeg043p(from)}: ${coaching.silentPrompt ?? coaching.reason}`);
      }
    }
    return handleInboundWhatsAppMessage.call(this, account, from, body, senderPhone, msgId);
  }

  public listPoolAccounts(): PoolAccountLiveStatus[] { return listPoolAccountsStatus(this.accounts, this.switcher, this.rotator, (acc) => this.getEngineForAccount(acc)); }
  public getPoolTelemetry() { return getPoolTelemetrySnapshot(this.listPoolAccounts(), this.switcher); }

  public switchActiveAccount(idOrPhone: string) {
    const account = this.findAccount(idOrPhone);
    if (!account) throw new Error(`WhatsApp account "${maskMsisdnAeg043p(idOrPhone)}" not found in fleet pool`);
    return this.switcher.switchAccount(account.id);
  }

  public connectAccount(idOrPhone: string) { return this.connectionManager.connectAccount(idOrPhone); }
  public reconnectSim(idOrPhone: string) { return this.connectAccount(idOrPhone); }
  public connectAllAccounts(staggerMs = 2500) { return this.connectionManager.connectAllAccounts(this.accounts, staggerMs); }
  public shutdownAll() { return this.connectionManager.shutdownAll(this.accounts); }
  public getVaultHealth() { return this.connectionManager.getVaultHealth(this.accounts); }
  public disconnectAccount(idOrPhone: string) { return this.connectionManager.disconnectAccount(idOrPhone); }
  public getAccountQr(idOrPhone: string) { return this.connectionManager.getAccountQr(idOrPhone); }
  public requestAccountPairingCode(idOrPhone: string) { return this.connectionManager.requestAccountPairingCode(idOrPhone); }
  public async dispatchRotatedOutreach(input: Parameters<typeof executeLindaOutreachHelper>[1]) { return executeLindaOutreachHelper(this, input); }

  public async dispatchDh2ThreeBubbles(input: { phoneDigits: string; tier: SimAccountTier; phoneNumber?: string; jid: string; leadName?: string; clusterName?: string; customHook?: string }) {
    const account = this.findAccount(input.phoneDigits) ?? this.getPrimaryAccount();
    const engine = this.getEngineForAccount(account);
    return simRateGovernor.dispatchThreeBubbles({
      phoneDigits: input.phoneDigits,
      tier: input.tier,
      phoneNumber: input.phoneNumber ?? account.phoneNumber,
      jid: input.jid,
      payload: { leadName: input.leadName, cluster: input.clusterName, propertyInquiry: input.customHook },
      transport: {
        sendStateTyping: async () => undefined,
        sendMessage: async (targetJid: string, text: string) => { await engine.sendMessage(targetJid, text); },
        hasLeadRepliedSince: async () => false,
      },
    } as unknown as Parameters<typeof simRateGovernor.dispatchThreeBubbles>[0]);
  }

  public async routeInboundTenantToViewing(input: { fromPhone: string; message: string; tenantName?: string; receivedOnLine?: string; preferredDate?: string }) {
    const routing = routeLeadDynamically({ leadId: input.fromPhone, currentRole: 'CAMPAIGN_RUNNER', dealType: 'LEASE', estimatedDealValueAed: 120_000, microIntentScore: 70 });
    const baseResult = await routeInboundTenantViewingInquiry({ ...input, primaryMasterPhone: PRIMARY_MASTER_PHONE });
    return { ...baseResult, ninaRouting: routing };
  }

  public getHeartbeatAlerts(nowMs = Date.now()) { return getPoolHeartbeatAlerts(this.accounts, (acc) => this.getEngineForAccount(acc), nowMs); }
}

export const lindaMultiSimPool = new LindaMultiSimPoolService();
export default lindaMultiSimPool;

process.once('SIGTERM', () => { void lindaMultiSimPool.shutdownAll(); });
process.once('SIGINT', () => { void lindaMultiSimPool.shutdownAll(); });
