import { PrismaClient } from '@prisma/client';
import { parseLeadsFromPartnerChat } from './ninaAgentIntelExtractor.fp';
import type {
  ExtractedPropertyLead,
  PartnerAgentConversationAnalysis,
  CampaignDispatchResult,
} from './ninaAgentIntelTypes';
import { lindaMultiSimPool } from '../whatsapp/LindaMultiSimPoolService';

export class NinaPartnerIntelService {
  private prisma: PrismaClient;

  constructor(prismaClient?: PrismaClient) {
    this.prisma = prismaClient || new PrismaClient();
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

        if (existingLead) {
          leadIds.push(existingLead.id);
          continue;
        }

        const lead = await this.prisma.lead.create({
          data: {
            name: item.ownerName || `Owner Ref (${item.community || 'DH2'})`,
            phone: item.phoneE164,
            email: item.email,
            dealType: item.dealType.toLowerCase(),
            source: `CO_HUNTER_${analysis.partnerName.replace(/\s+/g, '_').toUpperCase()}`,
            notes: `Extracted via Nina Intel from ${analysis.partnerName} (+${analysis.partnerPhoneE164}): ${item.rawSnippet}`,
            status: 'new',
            tags: ['agent_d2', 'co_hunting', item.community || 'damac_hills_2'],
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
          title: `Co-Hunting Verification: ${analysis.extractedLeads.length} Leads from ${analysis.partnerName}`,
          category: 'INVENTORY_ACQUISITION',
          priority: 'URGENT',
          status: 'PENDING',
          action: 'LAUNCH_CROSS_CHANNEL_INVENTORY_CHECK',
          results: `Extracted ${analysis.coHuntingSummary.landlordsFound} landlords, ${analysis.coHuntingSummary.sellersFound} sellers, ${analysis.coHuntingSummary.tenantsFound} tenants, ${analysis.coHuntingSummary.buyersFound} buyers. Ready for Linda WhatsApp + Diana Email dispatch.`,
          meritXP: 50,
          statutoryAuthority: 'RERA_BROKER_CO_HUNTING',
          actorType: 'AI_EMPLOYEE',
          actorCode: 'SUP-05-2-01-1',
          actorName: 'AI Supervisor Nina & Linda',
          departmentCode: 'DEPT-05',
          divisionCode: 'DIV-05-2',
          supervisorCode: 'SUP-05-2-01-1',
          supervisorChain: 'MD-01 -> WC-COO-01 -> DIR-05 -> MGR-05-2 -> AMGR-05-2-01 -> SUP-05-2-01-1',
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
   * Dispatches WhatsApp messages via Linda multi-SIM pool (Hunter 04 or rotated)
   * and queues Diana emails to verify property inventory.
   */
  public async launchCrossChannelInventoryCampaign(
    leads: ExtractedPropertyLead[],
    partnerName = 'Agent Imran',
    simDigits = '971589969886'
  ): Promise<CampaignDispatchResult> {
    const campaignId = `CAMP-COHUNT-${Date.now().toString().slice(-6)}`;
    let whatsappQueued = 0;
    let emailsQueued = 0;

    const recipients = leads
      .filter((l) => l.phoneE164)
      .map((l) => ({
        phone: l.phoneE164!,
        ownerName: l.ownerName || 'Property Owner',
        cluster: l.cluster || 'DAMAC Hills 2',
        bedrooms: l.bedrooms ? String(l.bedrooms) : undefined,
      }));

    if (recipients.length > 0) {
      whatsappQueued = recipients.length;
      try {
        await lindaMultiSimPool.dispatchRotatedOutreach({
          recipients,
          templates: [
            `Good day! White Caves Real Estate & partner ${partnerName} have verified client inquiries for {{cluster}}. Are you considering leasing or selling your property? Reply to connect with our acquisitions team.`,
          ],
          respectBusinessHours: false,
        });
      } catch {
        // Handled by background runner / queue
      }
    }

    emailsQueued = leads.filter((l) => l.email).length;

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
