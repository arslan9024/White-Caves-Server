import type { PrismaClient } from '@prisma/client';
import { prisma as defaultPrisma } from '../../database.js';
import { extractContactsFromText, parseLeadsFromPartnerChat, normalizePhone } from './ninaAgentIntelExtractor.fp.js';
import { NinaPartnerIntelService, ninaPartnerIntelService } from './NinaPartnerIntelService.js';
import { lindaCoBrokeResponder } from './LindaCoBrokeResponder.js';
import { createLogger } from '../../utils/logger.js';

const log = createLogger('UniversalBrokerIntelInterceptor');

export interface BrokerIntelInterceptionResult {
  isBrokerIntel: boolean;
  partnerAgentName?: string;
  partnerPhoneE164?: string;
  extractedContactsCount: number;
  autoCampaignLaunched: boolean;
  responseReply?: string;
  leadIds?: string[];
  taskId?: string;
}

export class UniversalBrokerIntelInterceptor {
  private prisma: PrismaClient;
  private intelService: NinaPartnerIntelService;

  constructor(prismaClient?: PrismaClient, intelService?: NinaPartnerIntelService) {
    this.prisma = prismaClient ?? defaultPrisma;
    this.intelService = intelService || (prismaClient ? new NinaPartnerIntelService(prismaClient) : ninaPartnerIntelService);
  }

  /**
   * Rejects WhatsApp group chats (@g.us), broadcasts, channels, and unresolved @lid IDs
   * so broker intel only runs on genuine 1-to-1 E.164 phone conversations.
   */
  public static isValidDirectPhoneSender(raw: string): boolean {
    if (!raw) return false;
    const lower = raw.toLowerCase().trim();
    if (
      lower.includes('@g.us') ||
      lower.includes('@broadcast') ||
      lower.includes('@newsletter') ||
      lower.includes('@lid') ||
      lower.startsWith('status@')
    ) {
      return false;
    }
    const digits = raw.replace(/\D/g, '');
    // Genuine E.164 mobile numbers are 9–13 digits; WhatsApp LIDs & group JIDs are 14–18 digits
    return digits.length >= 9 && digits.length <= 13;
  }

  /**
   * Checks whether incoming sender is a known partner agent, OR whether the message contains
   * signature broker sharing patterns (e.g., sharing owner/tenant emails, numbers, listing requests).
   */
  public async interceptInboundMessage(
    senderPhoneRaw: string,
    messageText: string,
    receivingSimPhone = '+971589969886'
  ): Promise<BrokerIntelInterceptionResult | null> {
    if (!UniversalBrokerIntelInterceptor.isValidDirectPhoneSender(senderPhoneRaw)) {
      return null;
    }
    const cleanSender = normalizePhone(senderPhoneRaw);
    if (!cleanSender || !messageText) return null;

    // 1. Check if sender exists in PartnerAgent collection
    let partner = await this.prisma.partnerAgent.findUnique({
      where: { phoneE164: cleanSender },
    });

    // 2. Scan text for contacts (emails or phone numbers other than sender's own number)
    const { emails, phones } = extractContactsFromText(messageText);
    const foreignPhones = phones.filter((p: any) => p !== cleanSender && p !== normalizePhone(receivingSimPhone));

    const containsSharedContacts = emails.length > 0 || foreignPhones.length > 0;
    const containsBrokerKeywords = /\b(broker|agent|commission|split|half|cobroke|co-broke|form i|shared with me|direct owner|direct landlord|direct seller)\b/i.test(
      messageText
    );

    // If not a registered partner and no broker signals/shared contacts, let standard flow proceed
    if (!partner && !containsSharedContacts && !containsBrokerKeywords) {
      return null;
    }

    // Auto-register sender as PartnerAgent if new colleague/agent sharing info
    if (!partner && (containsSharedContacts || containsBrokerKeywords)) {
      try {
        partner = await this.prisma.partnerAgent.upsert({
          where: { phoneE164: cleanSender },
          create: {
            fullName: `Partner Agent (${cleanSender.slice(-6)})`,
            phoneE164: cleanSender,
            sourceTag: 'AUTO_INBOUND_BROKER',
            communityFocus: 'DAMAC Hills 2',
            defaultCommissionSplit: 0.5,
            active: true,
          },
          update: { active: true },
        });
      } catch (err: any) {
        log.warn('Could not auto-upsert partner agent:', err?.message);
      }
    }

    const partnerName = partner?.fullName || `Agent (${cleanSender.slice(-4)})`;

    // 3. If the message contains shared contacts (owner/buyer/tenant leads), extract and auto-launch campaign
    if (containsSharedContacts) {
      log.info(`[BrokerIntel] Detected shared contacts from ${partnerName} (${cleanSender})`);

      const analysis = this.intelService.analyzePartnerMessages(
        [{ text: messageText }],
        partnerName,
        cleanSender
      );

      const ingestion = await this.intelService.ingestExtractedLeads(analysis);

      // STRICT MD DIRECTIVE: NO AUTONOMOUS CO-HUNTING CAMPAIGNS.
      // Extracted leads are recorded for MD review only. Zero autonomous dispatch.
      const autoCampaignLaunched = false;

      const replyDraft =
        `Received and verified! Thank you ${partnerName.split(' ')[0] || 'Partner'}. ` +
        `Our acquisitions desk (Linda & Diana) has queued verification with these ${analysis.extractedLeads.length} contact(s) ` +
        `under our standard 50/50 co-hunting split. We will notify you once inventory is confirmed.`;

      return {
        isBrokerIntel: true,
        partnerAgentName: partnerName,
        partnerPhoneE164: cleanSender,
        extractedContactsCount: analysis.extractedLeads.length,
        autoCampaignLaunched,
        responseReply: replyDraft,
        leadIds: ingestion.leadIds,
        taskId: ingestion.taskId,
      };
    }

    // 4. If no external contacts shared, but it's an inquiry/offering (Case 1..8 Co-Broke)
    const coBrokeResult = await lindaCoBrokeResponder.handleInboundMessage(cleanSender, messageText);
    if (coBrokeResult) {
      return {
        isBrokerIntel: true,
        partnerAgentName: partnerName,
        partnerPhoneE164: cleanSender,
        extractedContactsCount: 0,
        autoCampaignLaunched: false,
        responseReply: coBrokeResult.replyText,
        taskId: coBrokeResult.taskId,
      };
    }

    return null;
  }
}

export const universalBrokerIntelInterceptor = new UniversalBrokerIntelInterceptor();
