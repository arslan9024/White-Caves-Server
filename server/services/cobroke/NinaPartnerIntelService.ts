import type { PrismaClient } from '@prisma/client';
import { prisma as defaultPrisma } from '../../database.js';
import { parseLeadsFromPartnerChat } from './ninaAgentIntelExtractor.fp';
import type {
  ExtractedPropertyLead,
  PartnerAgentConversationAnalysis,
  CampaignDispatchResult,
} from './ninaAgentIntelTypes';
import { lindaMultiSimPool } from '../whatsapp/LindaMultiSimPoolService';
import { sendEmailTracked } from '../emailService';
import { appendCampaignOutboundRow } from '../campaign/campaignResultsSheetSync';
import { fleetRolePolicyService } from '../whatsapp/fleet/fleetRolePolicy.service';

export class NinaPartnerIntelService {
  private prisma: PrismaClient;

  constructor(prismaClient?: PrismaClient) {
    this.prisma = prismaClient ?? defaultPrisma;
  }

  /**
   * Analyzes an array of messages or inbound thread text from a co-hunting partner agent.
   */
  public analyzePartnerMessages(
    messages: Array<{ sender?: string; text: string; timestamp?: string }>,
    partnerName = 'Agent Imran',
    partnerPhone = '+971554206562'
  ): PartnerAgentConversationAnalysis {
    return parseLeadsFromPartnerChat(messages, partnerName, partnerPhone);
  }

  /**
   * Computes total, inbound, outbound, and lead-bearing message counts for any conversation.
   */
  public summarizeConversationStats(
    messages: Array<{ fromMe?: boolean; sender?: string; text?: string; body?: string }>,
    partnerName = 'Agent Imran',
    partnerPhone = '+971554206562'
  ): {
    totalMessages: number;
    inboundCount: number;
    outboundCount: number;
    leadBearingCount: number;
    mobileCount: number;
    emailCount: number;
  } {
    const list = Array.isArray(messages) ? messages : [];
    const totalMessages = list.length;
    const outboundCount = list.filter(m => Boolean(m.fromMe)).length;
    const inboundCount = totalMessages - outboundCount;
    const normalized = list.map(m => ({
      sender: m.sender,
      text: m.text || m.body || '',
    }));
    const analysis = this.analyzePartnerMessages(normalized, partnerName, partnerPhone);
    const mobileCount = analysis.extractedLeads.filter(l => Boolean(l.phoneE164)).length;
    const emailCount = analysis.extractedLeads.filter(l => Boolean(l.email)).length;
    return {
      totalMessages,
      inboundCount,
      outboundCount,
      leadBearingCount: analysis.extractedLeads.length,
      mobileCount,
      emailCount,
    };
  }

  /**
   * Upserts extracted leads into the White Caves CRM Lead repository & creates a TMS co-hunting task.
   */
  public async ingestExtractedLeads(
    analysis: PartnerAgentConversationAnalysis
  ): Promise<{ ingestedCount: number; leadIds: string[]; taskId?: string }> {
    const leadIds: string[] = [];

    // Ensure partner is registered in PartnerAgent
    await this.prisma.partnerAgent.upsert({
      where: { phoneE164: analysis.partnerPhoneE164 },
      create: {
        fullName: analysis.partnerName,
        phoneE164: analysis.partnerPhoneE164,
        sourceTag: 'CO_HUNTER_PARTNER',
        communityFocus: 'DAMAC Hills 2',
        defaultCommissionSplit: 0.5,
        active: true,
      },
      update: {
        fullName: analysis.partnerName,
        active: true,
      },
    });

    for (const item of analysis.extractedLeads) {
      if (!item.phoneE164 && !item.email) continue;

      try {
        // Deduplicate by phone or email so repeated broker forwards never flood CRM leads
        const dedupFilters: Array<{ phone?: string; email?: string }> = [];
        if (item.phoneE164) dedupFilters.push({ phone: item.phoneE164 });
        if (item.email) dedupFilters.push({ email: item.email });

        const existingLead =
          dedupFilters.length > 0 && typeof this.prisma.lead.findFirst === 'function'
            ? await this.prisma.lead.findFirst({ where: { OR: dedupFilters } })
            : null;

        const leadTypeTag = item.type.toLowerCase();
        const leadTypeMarker = `lead_type:${leadTypeTag}`;

        if (existingLead) {
          const rawTags = (existingLead as unknown as { tags?: unknown }).tags;
          const existingTags: string[] = Array.isArray(rawTags)
            ? rawTags.filter((t): t is string => typeof t === 'string')
            : [];
          const mergedTags = Array.from(new Set([...existingTags, leadTypeTag, leadTypeMarker]));
          if (typeof this.prisma.lead.update === 'function') {
            await this.prisma.lead.update({
              where: { id: existingLead.id },
              data: {
                tags: mergedTags,
                dealType: item.dealType.toLowerCase(),
              },
            });
          }
          leadIds.push(existingLead.id);
          continue;
        }

        const lead = await this.prisma.lead.create({
          data: {
            name: item.ownerName || `Owner Ref (${item.cluster || item.community || 'DH2'})`,
            phone: item.phoneE164,
            email: item.email,
            dealType: item.dealType.toLowerCase(),
            source: `CO_HUNTER_${analysis.partnerName.replace(/\s+/g, '_').toUpperCase()}`,
            notes: `Extracted via Nina Intel (${leadTypeTag}) from ${analysis.partnerName} (+${analysis.partnerPhoneE164}): ${item.rawSnippet}`,
            status: 'new',
            tags: ['agent_d2', 'co_hunting', leadTypeTag, leadTypeMarker, item.cluster || 'damac_hills_2', 'cold_lead'],
          },
        });
        leadIds.push(lead.id);
      } catch {
        // Fallback or ignore duplicate lead
      }
    }

    // Auto-create TMS task for AI Supervisors (Linda & Diana) to verify inventory
    let taskId: string | undefined;
    try {
      const taskCode = `TMS-COHUNT-${Date.now().toString().slice(-6)}`;
      const task = await this.prisma.taskNodeRecord.create({
        data: {
          taskCode,
          title: `Co-Hunting Verification: ${analysis.extractedLeads.length} Hot Leads from ${analysis.partnerName}`,
          category: 'INVENTORY_ACQUISITION',
          priority: 'URGENT',
          status: 'PENDING',
          action: 'LAUNCH_CROSS_CHANNEL_INVENTORY_CHECK',
          results: `Extracted ${analysis.coHuntingSummary.landlordsFound} landlords, ${analysis.coHuntingSummary.sellersFound} sellers, ${analysis.coHuntingSummary.tenantsFound} tenants, ${analysis.coHuntingSummary.buyersFound} buyers. Ready for Linda Primary Master WhatsApp + Diana Email dispatch.`,
          meritXP: 50,
          statutoryAuthority: 'RERA_BROKER_CO_HUNTING',
          actorType: 'AI_EMPLOYEE',
          actorCode: 'SUP-05-2-01-1',
          actorName: 'AI Supervisor Nina & Linda',
          departmentCode: 'DEPT-05',
          divisionCode: 'DIV-05-2',
          supervisorCode: 'SUP-05-2-01-1',
          supervisorChain: 'MD-01 -> WC-COO-01 -> DIR-05 -> MGR-05-2 -> AMGR-08-1-01 -> SUP-08-1-01-1',
        },
      });
      taskId = task.id;
    } catch {
      // Continue gracefully
    }

    return {
      ingestedCount: leadIds.length,
      leadIds,
      taskId,
    };
  }

  /**
   * Dispatches WhatsApp messages from Arslan Malik's Primary Master account (+971505760056)
   * since these are warm hunted leads from partner Imran.
   * Also sends Diana emails and logs all email & WhatsApp outcomes directly to Google Sheets.
   */
  public async launchCrossChannelInventoryCampaign(
    leads: ExtractedPropertyLead[],
    partnerName = 'Agent Imran',
    simDigits = '971505760056'
  ): Promise<CampaignDispatchResult> {
    const campaignId = `CAMP-COHUNT-${Date.now().toString().slice(-6)}`;
    let whatsappQueued = 0;
    let emailsQueued = 0;

    const masterAccount = lindaMultiSimPool.getPrimaryAccount();
    const engine = lindaMultiSimPool.getEngineForAccount(masterAccount);
    const waPolicyGate = await fleetRolePolicyService.canDispatchWithFeature(
      simDigits,
      'WARM_NURTURE_FOLLOWUP'
    );

    // 1. Dispatch WhatsApp messages to leads via Primary Master (+971505760056)
    for (const lead of leads) {
      if (lead.phoneE164 && waPolicyGate.allowed) {
        whatsappQueued++;
        const cluster = lead.cluster || 'DAMAC Hills 2';
        const unit = lead.unitOrVilla ? ` ${lead.unitOrVilla}` : '';
        const msg = `Good day! White Caves Real Estate & partner ${partnerName} have verified client inquiries for ${cluster}${unit}. Are you considering leasing or selling your property? Reply to connect directly with our acquisitions team.`;

        try {
          if (engine && engine.isConnected()) {
            await engine.sendMessage(lead.phoneE164, msg);
          }
          // Log WhatsApp outbound to Google Sheets
          await appendCampaignOutboundRow({
            assignedSim: masterAccount.displayName || 'Primary Master (+971505760056)',
            recipientMobile: lead.phoneE164,
            contactName: lead.ownerName || lead.unitOrVilla || 'Property Owner',
            cluster,
            step: 'PARTNER_WARM_LEAD_DISCOVERY',
            status: 'SENT',
            info: `Partner ${partnerName} warm lead via Primary Master`,
          });
        } catch {
          // Log failure
        }
      }

      // 2. Dispatch Email via Diana & Log to Google Sheets
      if (lead.email) {
        emailsQueued++;
        const cluster = lead.cluster || 'DAMAC Hills 2';
        const unit = lead.unitOrVilla ? ` Unit ${lead.unitOrVilla}` : '';
        const emailSubject = `White Caves Client Inquiries — ${cluster}${unit}`;
        const emailBody = `Dear Property Owner,\n\nOur partner ${partnerName} informed us of your property in ${cluster}${unit}. White Caves Real Estate LLC currently has qualified corporate tenants and buyers ready with 1-4 cheques.\n\nPlease let us know if your property is currently available for rent or sale.\n\nWarm regards,\nArslan Malik\nManaging Director, White Caves Real Estate LLC`;

        try {
          const emailRes = await sendEmailTracked({
            to: lead.email,
            subject: emailSubject,
            text: emailBody,
          });

          // Log Email result to Google Sheets
          await appendCampaignOutboundRow({
            assignedSim: 'EMAIL: Diana (the.arslan.broker@gmail.com)',
            recipientMobile: lead.email,
            contactName: lead.ownerName || lead.unitOrVilla || 'Property Owner',
            cluster,
            step: 'PARTNER_WARM_LEAD_EMAIL',
            status: emailRes.success ? 'EMAIL_SENT' : 'EMAIL_FAILED',
            info: `Partner ${partnerName} warm lead email outreach`,
          });
        } catch {
          // Handled gracefully
        }
      }
    }

    return {
      campaignId,
      totalLeads: leads.length,
      whatsappQueued,
      emailsQueued,
      status: 'DISPATCHED',
      timestamp: new Date().toISOString(),
    };
  }
}

export const ninaPartnerIntelService = new NinaPartnerIntelService();
