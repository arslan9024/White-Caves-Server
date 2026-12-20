import { prisma } from '../../database.js';
import { NinaPartnerIntelService } from '../cobroke/NinaPartnerIntelService.js';
import { lindaMultiSimPool } from './LindaMultiSimPoolService.js';
import { executeLindaOutreachHelper } from './lindaCampaignExecutor.js';
import { campaignTelemetryCollector } from './campaignTelemetryCollector.service.js';
import { formatOutreachWithLearnedStyle } from '../cobroke/ninaStyleLearner.service.js';

export const DH2_PART7_MASTER_PHONE = '+971589969886';
export const DH2_PART7_IMRAN_PHONE = '+971554206562';
export const DH2_PART7_CAMPAIGN_ID = 'camp-damac-hills-2-part7';

export type Dh2SpeedPreset = 'safe' | 'balanced' | 'fast';

export const DH2_SPEED_PRESETS: Record<Dh2SpeedPreset, { minDelayMs: number; maxDelayMs: number; label: string }> = {
  safe: { minDelayMs: 45000, maxDelayMs: 75000, label: 'Safe (45-75s)' },
  balanced: { minDelayMs: 25000, maxDelayMs: 45000, label: 'Balanced (25-45s)' },
  fast: { minDelayMs: 15000, maxDelayMs: 25000, label: 'Fast Max Safe (15-25s)' },
};

export interface Dh2Part7RunResult {
  masterPhone: string;
  imranPhone: string;
  messagesAnalyzed: number;
  extractedCount: number;
  ingestedLeadIds: string[];
  dispatchedCount: number;
  dryRun: boolean;
  syncState?: 'READY' | 'SYNCING';
  blocker?: string | null;
  recipients: Array<{ phone: string; email?: string; ownerName?: string; cluster?: string }>;
}

/**
 * Analyzes conversations between Imran (+971554206562) and Master (+971589969886),
 * extracts DH2 property owner phones/emails via NinaPartnerIntelService,
 * and dispatches greetings + rent/sale availability outreach via Linda Multi-SIM Pool.
 */
export async function runDh2Part7ImranSync(options: {
  messages?: Array<{ sender?: string; text: string; timestamp?: string }>;
  dryRun?: boolean;
  overrideQuietHours?: boolean;
  limit?: number;
  speedPreset?: Dh2SpeedPreset;
} = {}): Promise<Dh2Part7RunResult> {
  const dryRun = Boolean(options.dryRun);
  const limit = options.limit ?? 50;
  const speedPreset: Dh2SpeedPreset = options.speedPreset && options.speedPreset in DH2_SPEED_PRESETS ? options.speedPreset : 'balanced';
  const delayConfig = DH2_SPEED_PRESETS[speedPreset];
  const intelService = new NinaPartnerIntelService(prisma as unknown as Record<string, any>);

  let recipients: Array<{
    phone: string;
    email?: string;
    ownerName: string;
    cluster: string;
    leadType: any;
    customMessage: string;
  }> = [];

  // 1. Check already-prepared Part 7 leads in Prisma FIRST (skip WhatsApp history sync while queue is prepared)
  if (!options.messages || options.messages.length === 0) {
    try {
      const dbLeads = await prisma.lead.findMany({
        where: {
          phone: { not: null },
          OR: [
            { source: { contains: 'part7', mode: 'insensitive' } },
            { source: { contains: 'imran', mode: 'insensitive' } },
          ],
        },
        take: limit,
      });
      recipients = dbLeads
        .filter((l: any) => Boolean(l.phone))
        .map((l: any) => {
          const leadType = 'LANDLORD';
          const clusterName = 'DAMAC Hills 2';
          const greetingName = l.name || 'Property Owner';
          return {
            phone: String(l.phone),
            email: l.email || undefined,
            ownerName: greetingName,
            cluster: clusterName,
            leadType,
            customMessage: formatOutreachWithLearnedStyle(leadType, greetingName, clusterName),
          };
        });
    } catch (err) {
      console.error('[Part7] Prisma prepared-leads lookup failed:', err);
    }
  }

  let threadMessages = options.messages || [];
  let analysis: ReturnType<NinaPartnerIntelService['analyzePartnerMessages']> = {
    partnerName: 'Agent Imran',
    partnerPhoneE164: DH2_PART7_IMRAN_PHONE,
    totalMessagesAnalyzed: 0,
    extractedLeads: [],
    extractedEmails: [],
    extractedPhones: [],
    coHuntingSummary: { landlordsFound: 0, tenantsFound: 0, sellersFound: 0, buyersFound: 0 },
  };
  let ingestedLeadIds: string[] = [];

  // 2. Only analyze WhatsApp message history if no prepared leads exist in Prisma
  if (recipients.length === 0) {
    if (threadMessages.length === 0) {
      try {
        const connectedSims = lindaMultiSimPool
          .listPoolAccounts()
          .filter(a => a.isConnected)
          .sort((a, b) => (a.phoneNumber === DH2_PART7_MASTER_PHONE ? -1 : b.phoneNumber === DH2_PART7_MASTER_PHONE ? 1 : 0));
        for (let attempt = 0; attempt < 3 && threadMessages.length === 0; attempt++) {
          if (attempt > 0) {
            await new Promise(resolve => setTimeout(resolve, 2000));
          }
          for (const sim of connectedSims) {
            const engine = lindaMultiSimPool.getEngineForAccount(sim);
            const liveMsgs = await engine.getConversationHistory(DH2_PART7_IMRAN_PHONE, 500).catch(() => []);
            if (Array.isArray(liveMsgs) && liveMsgs.length > 0) {
              threadMessages = liveMsgs.map((m: any) => ({
                sender: m.fromMe ? DH2_PART7_MASTER_PHONE : (m.from || 'Agent Imran'),
                text: m.body || m.text || '',
                timestamp: m.timestamp ? new Date(m.timestamp * 1000).toISOString() : undefined,
              }));
              break;
            }
          }
        }
      } catch {
        threadMessages = [];
      }
    }

    analysis = intelService.analyzePartnerMessages(
      threadMessages,
      'Agent Imran',
      DH2_PART7_IMRAN_PHONE
    );

    if (analysis.extractedLeads.length > 0) {
      try {
        const ingested = await intelService.ingestExtractedLeads(analysis);
        ingestedLeadIds = ingested.leadIds;
      } catch {
        // non-fatal if DB unavailable in test/dry-run
      }
    }

    recipients = analysis.extractedLeads
      .filter(l => Boolean(l.phoneE164))
      .slice(0, limit)
      .map(l => {
        const leadType = l.type && l.type !== 'UNKNOWN' ? l.type : 'LANDLORD';
        const clusterName = l.cluster || 'DAMAC Hills 2';
        const greetingName = l.ownerName || (leadType === 'TENANT' || leadType === 'BUYER' ? 'Client' : 'Property Owner');
        const customMessage = formatOutreachWithLearnedStyle(leadType, greetingName, clusterName);

        return {
          phone: l.phoneE164!,
          email: l.email,
          ownerName: greetingName,
          cluster: clusterName,
          leadType,
          customMessage,
        };
      });
  }

  if (!dryRun) {
    process.env.LINDA_OUTREACH_PAUSED = 'false';
  }
  campaignTelemetryCollector.updatePart('part7', {
    status: 'RUNNING',
    queued: recipients.length,
  });

  // Ensure all queued Part 7 leads can be dispatched within 1 hour
  const fastMinDelayMs = Math.min(delayConfig.minDelayMs ?? 15_000, 15_000);
  const fastMaxDelayMs = Math.min(delayConfig.maxDelayMs ?? 25_000, 25_000);

  const dispatchResult =
    recipients.length > 0
      ? await executeLindaOutreachHelper(lindaMultiSimPool, {
          recipients,
          dryRun,
          overrideQuietHours: Boolean(options.overrideQuietHours),
          campaignId: DH2_PART7_CAMPAIGN_ID,
          minDelayMs: fastMinDelayMs,
          maxDelayMs: fastMaxDelayMs,
        } as unknown as Record<string, any>)
      : { dispatched: 0, sent: 0 };

  const blocker =
    recipients.length === 0
      ? `Waiting for Master SIM (${DH2_PART7_MASTER_PHONE}) Imran thread sync — auto-resume armed`
      : null;

  if (blocker) {
    campaignTelemetryCollector.updatePart('part7', {
      status: 'RUNNING',
      lastError: blocker,
    });
  }

  return {
    masterPhone: DH2_PART7_MASTER_PHONE,
    imranPhone: DH2_PART7_IMRAN_PHONE,
    messagesAnalyzed: threadMessages.length,
    extractedCount: analysis.extractedLeads.length,
    ingestedLeadIds,
    dispatchedCount: dispatchResult.dispatched ?? dispatchResult.sent ?? 0,
    dryRun,
    syncState: threadMessages.length > 0 ? 'READY' : 'SYNCING',
    blocker,
    recipients: recipients.map(r => ({
      phone: r.phone,
      email: r.email,
      ownerName: r.ownerName,
      cluster: r.cluster,
    })),
  };
}
