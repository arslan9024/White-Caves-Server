import { NinaLandlordCampaignService } from '../nina/ninaLandlordCampaignService.js';
import fs from 'node:fs';
import path from 'node:path';
import qrcode from 'qrcode';
import { getWhatsAppEngine, WhatsAppEngine, WhatsAppEngineStatus } from './WhatsAppEngine.js';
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
      this.accounts.map(a => ({ id: a.id, name: a.displayName, phone: a.phoneNumber, status: 'DISCONNECTED' }))
    );
    this.rotator = new MultiSimAccountRotator({ maxHourlySends: 18 });
  }

  public findAccount(idOrPhone: string): PoolAccountConfig | undefined {
    const clean = normalizePhoneDigits(idOrPhone);
    return this.accounts.find(
      a => a.id === idOrPhone || a.phoneNumber === idOrPhone || normalizePhoneDigits(a.phoneNumber) === clean
    );
  }

  public getHunterPoolAccounts(): PoolAccountConfig[] {
    return this.accounts.filter(a => !isPrimaryMasterAccount(a));
  }

  public getPrimaryAccount(): PoolAccountConfig {
    return this.accounts.find(a => isPrimaryMasterAccount(a)) || this.accounts[0];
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
      engine.on('message', (msg: { from?: string; body?: string; isFromMe?: boolean; senderPhone?: string }) => {
        if (!msg.isFromMe && msg.from && msg.body) {
          void this.handleInboundWhatsAppMessage(account, msg.from, msg.body, msg.senderPhone).catch(err =>
            log.warn('Inbound WhatsApp routing error', err)
          );
        }
      });
    }
    return engine;
  }

  private async handleInboundWhatsAppMessage(account: PoolAccountConfig, fromPhone: string, body: string, senderPhone?: string) {
    // 0. Strict Anti-Spam Guard: NEVER auto-process or reply to WhatsApp group chats, status broadcasts, or channels
    const lowerFrom = String(fromPhone || '').toLowerCase();
    if (
      lowerFrom.endsWith('@g.us') ||
      lowerFrom.endsWith('@broadcast') ||
      lowerFrom.endsWith('@newsletter') ||
      lowerFrom.startsWith('status@')
    ) {
      return { ignoredGroupOrBroadcast: true, fromPhone };
    }

    // 1. Universal Broker & Co-Hunting Interceptor (Nina & Linda Option A)
    // Evaluates across ALL lines (Primary Master +971505760056, Master Closer +971563616136, Hunter 04 +971589969886,
    // and all other master/hunter SIM lines) whenever ANY agent, broker, or colleague shares owner/client contacts or inquiries.
    try {
      const { universalBrokerIntelInterceptor } = await import('../cobroke/UniversalBrokerIntelInterceptor.js');
      const brokerIntel = await universalBrokerIntelInterceptor.interceptInboundMessage(
        senderPhone || fromPhone,
        body,
        account.phoneNumber
      );
      if (brokerIntel?.isBrokerIntel) {
        log.info(`[BrokerIntel] Handled inbound on ${account.displayName} (${account.phoneNumber}) from ${brokerIntel.partnerAgentName} (${brokerIntel.extractedContactsCount} contacts extracted)`);
        getSocketServer()?.emitLindaHotLead({
          id: brokerIntel.taskId || `cobroke-${Date.now()}`,
          phone: fromPhone,
          name: brokerIntel.partnerAgentName || `Partner Agent (${fromPhone})`,
          category: 'CO_BROKE_INTEL_EXTRACTED',
          project: 'DAMAC Hills 2',
          inquiry: `${brokerIntel.extractedContactsCount} leads extracted. Auto-reply: ${process.env.LINDA_COBROKE_AUTOREPLY_ENABLED === 'true' ? 'ENABLED' : 'DRAFT_ONLY'}`,
          confidence: 0.98,
          assignedAgent: 'AI Nina & Linda (SUP-05-2-01-1)',
          timestamp: new Date().toISOString(),
        });

        // STRICT ZERO-UNAPPROVED-SEND GATE: Only auto-reply to partner agents when MD explicitly enables it
        if (brokerIntel.responseReply && process.env.LINDA_COBROKE_AUTOREPLY_ENABLED === 'true') {
          const engine = this.getEngineForAccount(account);
          try {
            await engine.sendMessage(fromPhone, brokerIntel.responseReply);
          } catch (replyErr: any) {
            log.warn('Could not send auto-reply to partner agent:', replyErr?.message);
          }
        }

        return { handledByBrokerIntel: true, ...brokerIntel };
      }
    } catch (err: any) {
      log.warn('Broker intel interception error:', err?.message);
    }

    // 2. MD Keypad & Operational Bridge (for explicit MD control commands like "0", "status", "pair", etc.)
    if (isPrimaryMasterAccount(account)) {
      const { handleMdWhatsAppCommand } = await import('./mdWhatsAppKeypadBridge.js');
      const engine = this.getEngineForAccount(account);
      if (await handleMdWhatsAppCommand(engine, fromPhone, body, senderPhone)) {
        return { handledByMdBridge: true };
      }
    }

    // DAMAC Hills 2 Inbound Reply Auto-Classifier & Identity Query Interceptor
    try {
      const { classifyInboundLandlordReply } = await import('./dh2InboundReplyClassifier.js');
      const classified = classifyInboundLandlordReply(body);

      // Handle IDENTITY_QUERY: reply strictly with locked identity text without leaking extra details
      if (classified.category === 'IDENTITY_QUERY' && classified.autoReplyText) {
        log.info(`[DH2 Identity Query] Landlord ${fromPhone} asked who this is. Sending locked identity reply.`);
        const engine = this.getEngineForAccount(account);
        await engine.sendMessage(fromPhone, classified.autoReplyText).catch(err => {
          log.warn(`Failed to dispatch identity reply to ${fromPhone}:`, err?.message);
        });

        getSocketServer()?.emitLindaHotLead({
          id: `ident-${Date.now()}`,
          phone: fromPhone,
          name: `Landlord (${fromPhone})`,
          category: 'IDENTITY_QUERY_REPLIED',
          project: 'DAMAC Hills 2',
          inquiry: `Owner asked identity. Dispatched locked reply: "${classified.autoReplyText}"`,
          confidence: 0.95,
          assignedAgent: 'AI Linda (SUP-05-2-01-1)',
          timestamp: new Date().toISOString(),
        });
        return { handledByIdentityClassifier: true, category: classified.category };
      }

      // Live AI Nina Intent Stream (Read-Only Telemetry — Zero Outbound Sends)
      if (classified.category !== 'GENERAL_QUERY') {
        log.info(`[NinaIntent] ${account.id} (${account.phoneNumber}) ← ${senderPhone || fromPhone} classified as ${classified.category}`);
        getSocketServer()?.emitLindaHotLead({
          id: `nina-intent-${Date.now()}`,
          phone: senderPhone || fromPhone,
          name: `Owner (${senderPhone || fromPhone})`,
          category: `NINA_${classified.category}`,
          project: 'DAMAC Hills 2',
          inquiry: `[${account.phoneNumber}] ${body.slice(0, 120)}`,
          confidence: 0.9,
          assignedAgent: 'AI Nina (SUP-05-2-01-1)',
          timestamp: new Date().toISOString(),
        });
      }
    } catch (err: any) {
      log.warn('DH2 Inbound Reply Classifier error:', err?.message);
    }
    if (!isPrimaryMasterAccount(account)) {
      const landlordSync = await processLandlordAvailabilityReply({
        hunterSimPhone: account.phoneNumber, landlordPhone: fromPhone, message: body,
      });
      if (landlordSync.syncedToMaryVault) {
        log.info(`Mary Vault auto-populated from Hunter SIM ${account.phoneNumber} -> ${landlordSync.handoff?.handoffId}`);
        getSocketServer()?.emitLindaHotLead({
          id: landlordSync.handoff?.handoffId || `landlord-${Date.now()}`,
          phone: fromPhone,
          name: `Landlord (${fromPhone})`,
          category: 'LANDLORD_AVAILABLE_SYNCED',
          project: landlordSync.cluster || 'DAMAC Hills 2',
          unit: landlordSync.unitNumber,
          inquiry: `Available unit synced at AED ${landlordSync.askingRentAed ?? 'TBD'}`,
          confidence: 0.95,
          assignedAgent: 'AI Mary (SUP-06-1-01-1) -> MD Closer (+971505760056)',
          timestamp: new Date().toISOString(),
        });
        return landlordSync;
      }
    }
    const tenant = await this.routeInboundTenantToViewing({ fromPhone, message: body, receivedOnLine: account.phoneNumber });
    if (tenant?.routed) {
      getSocketServer()?.emitLindaHotLead({
        id: `tenant-${Date.now()}`,
        phone: fromPhone,
        name: `Tenant (${fromPhone})`,
        category: 'TENANT_VIEWING_MATCHED',
        project: tenant.cluster || 'DAMAC Hills 2',
        inquiry: `Matched ${tenant.matchedUnits?.length ?? 0} ${tenant.bedrooms ?? ''}-BR unit(s) for viewing`,
        confidence: 0.9,
        assignedAgent: 'AI Daisy (SUP-05-2-01-1)',
        timestamp: new Date().toISOString(),
      });
    }
    return tenant;
  }

  public listPoolAccounts(): PoolAccountLiveStatus[] {
    const active = this.switcher.getActiveAccount();
    const sessionsBase = path.resolve(process.cwd(), process.env.LINDA_SESSIONS_PATH || LINDA_SESSIONS_PATH || './.linda-sessions');
    return this.accounts.map(account => {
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
    const hunters = accounts.filter(a => !isPrimaryMasterAccount(a));
    const totalHunterHourlyCapacity = hunters.reduce((sum, a) => sum + a.hourlyLimit, 0);
    const totalHunterHourlyUsed = hunters.reduce((sum, a) => sum + a.hourlySent, 0);
    return {
      poolSize: accounts.length, hunterPoolSize: hunters.length, primaryMasterPhone: PRIMARY_MASTER_PHONE,
      primaryMasterProtectedFromColdOutreach: true, connectedCount: accounts.filter(a => a.isConnected).length,
      connectedHunterCount: hunters.filter(a => a.isConnected).length, activeAccount: this.switcher.getActiveAccount(),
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

  public async connectAccount(idOrPhone: string) {
    const account = this.findAccount(idOrPhone);
    if (!account) throw new Error(`WhatsApp account "${idOrPhone}" not found in 10-SIM pool`);
    const engine = this.getEngineForAccount(account);
    if (!engine.isConnected() && engine.getStatus() !== WhatsAppEngineStatus.AUTHENTICATING) {
      void engine.initialize().catch(err => log.error(`Failed initializing ${account.phoneNumber}:`, err));
    }
    return {
      account: account.phoneNumber, displayName: account.displayName, simTier: account.simTier,
      status: engine.getStatus(), isConnected: engine.isConnected(), qrAvailable: Boolean(engine.getQRCode()),
    };
  }

  public async connectAllAccounts() {
    const results = [];
    for (const account of this.accounts) results.push(await this.connectAccount(account.phoneNumber));
    return results;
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

  public async requestAccountPairingCode(idOrPhone: string) {
    const account = this.findAccount(idOrPhone);
    if (!account) throw new Error(`WhatsApp account "${idOrPhone}" not found in 10-SIM pool`);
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
  public async dispatchRotatedOutreach(input: {
    recipients: Array<{ phone: string; ownerName?: string; cluster?: string; unitRef?: string; bedrooms?: string }>;
    templates?: string[];
    dryRun?: boolean;
    respectBusinessHours?: boolean;
    scheduleCadence?: boolean;
    simActivatedAtMap?: Record<string, Date | string>;
    dbOverride?: any;
  }) {
    if (!input.dryRun && process.env.LINDA_OUTREACH_PAUSED !== 'false') {
      log.warn('[CIRCUIT BREAKER] All outreach campaigns are currently paused by MD.');
      return { total: 0, sent: 0, dryRunCount: 0, dncSuppressedCount: 0, dispatched: 0, scheduled: 0, suppressed: input.recipients.length, failed: 0, activeSimCount: 0, policyViolations: ['GLOBAL_OUTREACH_PAUSED'], primaryMasterProtected: PRIMARY_MASTER_PHONE, plan: [] };
    }
    const templates = input.templates?.length ? input.templates : DH2_LANDLORD_TEMPLATES;
    const hunterAccounts = this.listPoolAccounts().filter(a => !isPrimaryMasterAccount(a));
    const connectedHunters = hunterAccounts.filter(a => a.isConnected);
    const activeHunters = connectedHunters.length ? connectedHunters : hunterAccounts;
    const availableHunterPhones = activeHunters.filter(a => {
      const warmup = computeSimWarmupPolicy(input.simActivatedAtMap?.[a.phoneNumber]);
      return a.hourlySent < Math.min(a.hourlyLimit, warmup.hourlyCap);
    }).map(a => a.phoneNumber);
    const fridayPause = isFridayPrayerPause();
    const outsideHours = input.respectBusinessHours !== false && (!isDubaiBusinessHours() || fridayPause);

    const plan: Array<{
      to: string; assignedSim: string; delayMs: number; message: string;
      status: 'sent' | 'dry_run' | 'queued_outside_hours' | 'no_connected_sim' | 'rate_capped' | 'dnc_suppressed' | 'error';
      error?: string;
    }> = [];

    for (let i = 0; i < input.recipients.length; i++) {
      const target = input.recipients[i];
      const cleanTo = normalizePhoneDigits(target.phone);
      const delayMs = i === 0 ? 0 : computeAntiBanDelayMs();
      const message = rotateTemplate('dh2-landlord-outreach', templates)
        .replace(/\{\{ownerName\}\}/g, target.ownerName || 'Valued Owner')
        .replace(/\{\{cluster\}\}/g, target.cluster || 'DAMAC Hills 2')
        .replace(/\{\{unitRef\}\}/g, target.unitRef || 'your villa/townhouse')
        .replace(/\{\{bedrooms\}\}/g, target.bedrooms || '3');

      if (await isPhoneSuppressed(cleanTo, input.dbOverride)) {
        plan.push({ to: cleanTo, assignedSim: 'none', delayMs: 0, message, status: 'dnc_suppressed', error: 'Global DNC opt-out active' });
        continue;
      }
      const now = Date.now();
      const eligibleHunters = this.listPoolAccounts()
        .filter(a => !isPrimaryMasterAccount(a))
        .filter(a => !connectedHunters.length || a.isConnected)
        .filter(a => (this.simErrorCooldownUntil.get(a.phoneNumber) ?? 0) <= now)
        .filter(a => {
          const warmup = computeSimWarmupPolicy(input.simActivatedAtMap?.[a.phoneNumber]);
          return a.hourlySent < Math.min(a.hourlyLimit, warmup.hourlyCap);
        })
        .map(a => a.phoneNumber);
      const selectedSim = this.rotator.selectBestAccount(eligibleHunters);
      if (!selectedSim) {
        plan.push({ to: cleanTo, assignedSim: 'none', delayMs, message, status: 'rate_capped', error: 'All 9 Hunter SIMs at warmup/hourly anti-ban cap' });
        continue;
      }
      if (input.dryRun) {
        this.rotator.recordSend(selectedSim);
        plan.push({ to: cleanTo, assignedSim: selectedSim, delayMs, message, status: 'dry_run' });
        continue;
      }
      if (outsideHours) {
        plan.push({ to: cleanTo, assignedSim: selectedSim, delayMs, message, status: 'queued_outside_hours', error: fridayPause ? 'Friday prayer pause (12:00–14:30 GST)' : undefined });
        continue;
      }
      const ninaAuth = NinaLandlordCampaignService.validateOutreachAuthorization({ campaignId: 'camp-damac-hills-2', partId: 'part-1-discovery-greeting', recipientPhone: cleanTo, messageText: message, senderPhone: selectedSim });
      if (!ninaAuth.authorized) {
        plan.push({ to: cleanTo, assignedSim: 'none', delayMs: 0, message, status: 'dnc_suppressed', error: ninaAuth.reason });
        continue;
      }
      const account = this.findAccount(selectedSim)!;
      const engine = this.getEngineForAccount(account);
      if (!engine.isConnected()) {
        plan.push({ to: cleanTo, assignedSim: selectedSim, delayMs, message, status: 'no_connected_sim', error: `Hunter SIM ${selectedSim} not paired yet` });
        continue;
      }
      if (delayMs > 0) await new Promise(resolve => setTimeout(resolve, delayMs));
      try {
        await engine.sendMessage(cleanTo, message);
        this.rotator.recordSend(selectedSim);
        if (input.scheduleCadence !== false) {
          await scheduleHunter3TouchCadence({
            landlordPhone: cleanTo, ownerName: target.ownerName, cluster: target.cluster || 'DAMAC Hills 2',
            unitRef: target.unitRef || 'TBD', bedrooms: target.bedrooms, hunterSimPhone: selectedSim, dbOverride: input.dbOverride,
          });
        }
        plan.push({ to: cleanTo, assignedSim: selectedSim, delayMs, message, status: 'sent' });
      } catch (err) {
        this.simErrorCooldownUntil.set(selectedSim, Date.now() + 60_000);
        plan.push({ to: cleanTo, assignedSim: selectedSim, delayMs, message, status: 'error', error: err instanceof Error ? err.message : 'Send failed' });
      }
    }

    return {
      total: plan.length, sent: plan.filter(p => p.status === 'sent').length,
      dryRunCount: plan.filter(p => p.status === 'dry_run').length,
      dncSuppressedCount: plan.filter(p => p.status === 'dnc_suppressed').length,
      connectedHunterSims: connectedHunters.length, primaryMasterProtected: PRIMARY_MASTER_PHONE,
      outsideDubaiHours: outsideHours, fridayPrayerPauseActive: fridayPause, plan,
    };
  }

  public async routeInboundTenantToViewing(input: {
    fromPhone: string;
    message: string;
    tenantName?: string;
    receivedOnLine?: string;
    preferredDate?: string;
  }) {
    return routeInboundTenantViewingInquiry({
      ...input,
      primaryMasterPhone: PRIMARY_MASTER_PHONE,
    });
  }
}

export const lindaMultiSimPool = new LindaMultiSimPoolService();
export default lindaMultiSimPool;
