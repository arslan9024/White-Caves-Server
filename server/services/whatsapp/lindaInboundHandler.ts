import { createLogger } from '../../utils/logger.js';
import { getSocketServer } from '../socketServer.js';
import { processLandlordAvailabilityReply } from './dh2LandlordReplyVaultSync.js';
import { lindaMultiSimPool } from './LindaMultiSimPoolService.js';
import { isPrimaryMasterAccount, type PoolAccountConfig } from './lindaPoolAccountsConfig.js';
import { evaluateNinaConversationRules } from '../nina/ninaConversationRules.fp.js';
import {
  clusterObjectionsSemantically,
  anchorDldEjariMarketComp,
} from '../nina/ninaIntelligence.js';
import { OutboundIdempotencyGuard } from '../nina/leadToDealPipeline.js';
import { InboundMessageDeduplicator } from './inboundDeduplicator.js';
import { buildUnifiedLeadContext } from '../nina/predictive/crossChannelContext.service.js';
import { evaluateLindaOutreachSchedule } from './campaigns/lindaOutreachScheduleGuard.fp.js';
import { offHoursInboundQueueService } from './offHoursInboundQueue.service.js';
import { fleetRolePolicyService } from './fleet/fleetRolePolicy.service.js';

const logger = createLogger('LindaInboundHandler');
const inboundReplyIdempotencyGuard = new OutboundIdempotencyGuard();
const inboundMessageDeduplicator = new InboundMessageDeduplicator();

export async function handleInboundWhatsAppMessage(
  this: any,
  account: PoolAccountConfig,
  fromPhone: string,
  body: string,
  senderPhone?: string,
  messageId?: string
) {
    if (messageId && inboundMessageDeduplicator.isDuplicate(messageId)) {
      return { duplicate: true, messageId, fromPhone };
    }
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

    // 0.5 Jen Wang (Google Contacts) auto-lookup / upsert for inbound WhatsApp lead phone
    const rawLeadPhone = String(senderPhone || fromPhone || '').replace(/@(c\.us|s\.whatsapp\.net|lid)$/i, '').trim();
    if (rawLeadPhone) {
      import('../nina/ninaGoogleContactsLabelSync.js')
        .then(({ findOrUpsertLeadContact }) => findOrUpsertLeadContact({ phone: rawLeadPhone }))
        .catch((err: any) => {
          logger.warn('[JenWang] Linda WhatsApp contact sync skipped:', err?.message);
        });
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
        logger.info(`[BrokerIntel] Handled inbound on ${account.displayName} (${account.phoneNumber}) from ${brokerIntel.partnerAgentName} (${brokerIntel.extractedContactsCount} contacts extracted)`);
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
          const phoneDigits = String(senderPhone || fromPhone || '').replace(/\D/g, '');
          if (inboundReplyIdempotencyGuard.markSent(phoneDigits, 'broker_intel_reply') && (await fleetRolePolicyService.canDispatchWithFeature(account.phoneNumber || account.id, 'WARM_NURTURE_FOLLOWUP')).allowed) {
            const engine = (this ?? lindaMultiSimPool).getEngineForAccount(account);
            try {
              await engine.sendMessage(fromPhone, brokerIntel.responseReply);
            } catch (replyErr: any) {
              logger.warn('Could not send auto-reply to partner agent:', replyErr?.message);
            }
          }
        }

        return { handledByBrokerIntel: true, ...brokerIntel };
      }
    } catch (err: any) {
      logger.warn('Broker intel interception error:', err?.message);
    }

    // 1.5 Nina Semantic Objection Clustering & DLD/Ejari Market-Comp Advisory
    if (body && body.trim().length > 0) {
      const objectionAnalysis = clusterObjectionsSemantically([body]);
      if (objectionAnalysis.dominantCluster !== 'OTHER') {
        const compAnchor = anchorDldEjariMarketComp({
          clusterName: 'DH2',
          dealType: 'LEASE',
          quotedAed: 120_000,
          areaSqFt: 1_200,
          ejariMedianAnnualRentAed: 115_000,
        });
        logger.info(
          `[Nina Semantic] Objection=${objectionAnalysis.dominantCluster} | Pivot="${objectionAnalysis.clusters[0]?.recommendedPivot}" | Anchor="${compAnchor.anchorLine}"`
        );
      }
      buildUnifiedLeadContext({
        leadId: rawLeadPhone || fromPhone,
        phone: rawLeadPhone || undefined,
        channel: 'WHATSAPP',
        body,
      }).catch(() => {});
    }

    // 1.5 DH2 Part 7 Auto-Trigger: Sync & dispatch when Agent Imran (+971554206562) sends a message
    if (String(fromPhone || '').includes('554206562') || String(senderPhone || '').includes('554206562')) {
      import('./dh2Part7ImranSync.service.js')
        .then(({ runDh2Part7ImranSync }) =>
          runDh2Part7ImranSync({
            messages: [{ sender: fromPhone || 'Agent Imran', text: body, timestamp: new Date().toISOString() }],
            dryRun: false,
            overrideQuietHours: false,
          })
        )
        .catch((err: any) => {
          logger.warn('[DH2 Part 7] Auto-sync error:', err?.message);
        });
    }

    // 2. MD Keypad & Operational Bridge (for explicit MD control commands like "0", "status", "pair", etc.)
    // Strict isolation: master / MD_BRIDGE sessions NEVER fall through to CRM Lead.create or LeadScoringMiddleware.
    if (isPrimaryMasterAccount(account) || (account as { sessionType?: string })?.sessionType === 'master') {
      const { handleMdWhatsAppCommand } = await import('./mdWhatsAppKeypadBridge.js');
      const engine = (this ?? lindaMultiSimPool)?.getEngineForAccount?.(account);
      if (engine) {
        await handleMdWhatsAppCommand(engine, fromPhone, body, senderPhone);
      }
      return { handledByMdBridge: true, isolatedMasterSession: true };
    }

    // DAMAC Hills 2 Inbound Reply Auto-Classifier & Identity Query Interceptor
    try {
      const { classifyInboundLandlordReply } = await import('./dh2InboundReplyClassifier.js');
      const classified = classifyInboundLandlordReply(body);
      const phoneDigits = String(senderPhone || fromPhone || '').replace(/\D/g, '');
      const scheduleDecision = evaluateLindaOutreachSchedule();
      const ninaDecision = evaluateNinaConversationRules({
        phoneDigits,
        step: 'DISCOVERY',
        alreadySentThisMessage: inboundReplyIdempotencyGuard.hasSent(phoneDigits, 'identity_query'),
        isDncSuppressed: false,
        withinQuietHours: !scheduleDecision.allowed,
        isAuthorizedSender: isPrimaryMasterAccount(account),
        inboundText: body,
      });

      if (ninaDecision.violations.includes('DNC_OPT_OUT_ACTIVE')) {
        logger.info(`[NinaRules] DNC/STOP opt-out detected for ${phoneDigits}; blocking outbound replies.`);
        return { handledByNinaRules: true, blocked: true, violations: ninaDecision.violations };
      }

      if (ninaDecision.escalateToHuman) {
        getSocketServer()?.emitLindaHotLead({
          id: `nina-escalate-${Date.now()}`,
          phone: senderPhone || fromPhone,
          name: `Owner (${senderPhone || fromPhone})`,
          category: 'NINA_HUMAN_ESCALATION',
          project: 'DAMAC Hills 2',
          inquiry: `[${account.phoneNumber}] Escalated to human broker: ${body.slice(0, 120)}`,
          confidence: 0.95,
          assignedAgent: 'AI Nina -> Human Broker',
          timestamp: new Date().toISOString(),
        });
      }

      // Lead temperature progression: Cold -> Warm (any reply) -> Hot (details/request for selling, buying, or leasing)
      if (!String(fromPhone || '').includes('554206562')) {
        const digits = String(fromPhone || '').replace(/\D/g, '').slice(-9);
        if (digits.length >= 7) {
          const isHotIntent =
            classified.category === 'AVAILABLE_RENT' ||
            classified.category === 'AVAILABLE_SALE' ||
            /\b(sell|selling|buy|buying|lease|leasing|rent|renting|available|viewing|price|aed|bedroom|br|villa|townhouse|unit)\b/i.test(body);
          const nextTempTag = isHotIntent ? 'hot_lead' : 'warm_lead';
          const nextStatus = isHotIntent ? 'qualified' : 'contacted';

          (await import('../../database.js')).prisma.lead
            .findFirst({ where: { phone: { contains: digits } } })
            .then(async (lead: any) => {
              if (!lead) return;
              const existingTags: string[] = Array.isArray(lead.tags) ? lead.tags : [];
              const filteredTags = existingTags.filter((t) => t !== 'cold_lead' && t !== 'warm_lead' && t !== 'hot_lead');
              await (await import('../../database.js')).prisma.lead.update({
                where: { id: lead.id },
                data: {
                  status: nextStatus,
                  tags: Array.from(new Set([...filteredTags, nextTempTag])),
                },
              });
            })
            .catch(() => {});
        }
      }

      // Handle IDENTITY_QUERY: reply strictly with locked identity text without leaking extra details
      // During Asia/Dubai GST curfew, queue the reply for the next 08:00 / 15:00 GST window instead of sending at night.
      if (classified.category === 'IDENTITY_QUERY' && classified.autoReplyText) {
        if (!scheduleDecision.allowed) {
          const targetPhoneDigits = String(account.phoneNumber || account.id || '').replace(/\D/g, '') || account.id;
          const queued = offHoursInboundQueueService.enqueue({
            phoneDigits: targetPhoneDigits,
            recipientJid: fromPhone,
            inboundBody: body,
            replyText: classified.autoReplyText,
            category: classified.category,
            messageId,
          });
          return {
            handledByIdentityClassifier: true,
            queuedForNextWindow: true,
            scheduledForIso: queued.item.scheduledForIso,
            category: classified.category,
          };
        }

        logger.info(`[DH2 Identity Query] Landlord asked who this is. Sending locked identity reply.`);
        const engine = (this ?? lindaMultiSimPool)?.getEngineForAccount?.(account);
        if (
          engine &&
          ninaDecision.allowOutbound &&
          (await fleetRolePolicyService.canDispatchWithFeature(account.phoneNumber || account.id, 'WARM_NURTURE_FOLLOWUP')).allowed &&
          inboundReplyIdempotencyGuard.markSent(phoneDigits, 'identity_query')
        ) {
          await engine.sendMessage(fromPhone, classified.autoReplyText).catch((err: any) => {
            logger.warn(`Failed to dispatch identity reply:`, err?.message);
          });
        }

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

      // Live AI Nina Draft Reply (Approval-Gated — Zero Auto-Send)
      if (!String(fromPhone || '').includes('554206562')) {
        const draftReply =
          classified.category === 'AVAILABLE_RENT'
            ? 'Thank you for confirming! Could you please share the expected annual rent in AED, cheque terms, and when the unit is available for viewing?'
            : classified.category === 'AVAILABLE_SALE'
              ? 'Thank you for letting us know! Could you please share your asking price in AED and whether the unit is vacant or tenanted?'
              : classified.category === 'IDENTITY_QUERY' && classified.autoReplyText
                ? classified.autoReplyText
                : 'Thank you for your reply! This is Nina from White Caves Real Estate. Are you currently looking to rent or sell your DAMAC Hills 2 property?';

        getSocketServer()?.emitLindaHotLead({
          id: `nina-draft-${Date.now()}`,
          phone: senderPhone || fromPhone,
          name: `Owner (${senderPhone || fromPhone})`,
          category: 'NINA_DRAFT_REPLY_PENDING_APPROVAL',
          project: 'DAMAC Hills 2',
          inquiry: draftReply,
          confidence: 0.92,
          assignedAgent: 'AI Nina (Pending Approval)',
          timestamp: new Date().toISOString(),
        });
      }

      // Live AI Nina Intent Stream (Read-Only Telemetry — Zero Outbound Sends)
      if (classified.category !== 'GENERAL_QUERY') {
        logger.info(`[NinaIntent] ${account.id} (${account.phoneNumber}) ← ${classified.category}`);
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
      logger.warn('DH2 Inbound Reply Classifier error:', err?.message);
    }
    if (!isPrimaryMasterAccount(account)) {
      const landlordSync = await processLandlordAvailabilityReply({
        hunterSimPhone: account.phoneNumber, landlordPhone: fromPhone, message: body,
      });
      if (landlordSync.syncedToMaryVault) {
        logger.info(`Mary Vault auto-populated from Hunter SIM ${account.phoneNumber} -> ${landlordSync.handoff?.handoffId}`);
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
    const poolRouter = this ?? lindaMultiSimPool;
    if (typeof poolRouter?.routeInboundTenantToViewing !== 'function') {
      logger.warn('routeInboundTenantToViewing unavailable on pool router');
      return { routed: false, reason: 'viewing_router_unavailable' };
    }
    const tenant = await poolRouter.routeInboundTenantToViewing({ fromPhone, message: body, receivedOnLine: account.phoneNumber });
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

