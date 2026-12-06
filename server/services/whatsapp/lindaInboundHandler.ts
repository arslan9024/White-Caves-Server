import { lindaMultiSimPool } from './LindaMultiSimPoolService.js';
import { isPrimaryMasterAccount, type PoolAccountConfig } from './lindaPoolAccountsConfig.js';

declare const log: any;
declare const getSocketServer: any;
declare const processLandlordAvailabilityReply: any;

export async function handleInboundWhatsAppMessage(this: any, account: PoolAccountConfig, fromPhone: string, body: string, senderPhone?: string) {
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
          const engine = (this ?? lindaMultiSimPool).getEngineForAccount(account);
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
      const engine = (this ?? lindaMultiSimPool).getEngineForAccount(account);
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
        const engine = (this ?? lindaMultiSimPool).getEngineForAccount(account);
        await engine.sendMessage(fromPhone, classified.autoReplyText).catch((err: any) => {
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

