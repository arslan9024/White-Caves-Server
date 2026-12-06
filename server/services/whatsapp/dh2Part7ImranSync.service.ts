import { prisma } from '../../database.js';
import { NinaPartnerIntelService } from '../cobroke/NinaPartnerIntelService.js';
import { lindaMultiSimPool } from './LindaMultiSimPoolService.js';
import { executeLindaOutreachHelper } from './lindaCampaignExecutor.js';
import { campaignTelemetryCollector } from './campaignTelemetryCollector.service.js';

export const DH2_PART7_MASTER_PHONE = '+971589969886';
export const DH2_PART7_IMRAN_PHONE = '+971554206562';
export const DH2_PART7_CAMPAIGN_ID = 'camp-damac-hills-2-part7';

export interface Dh2Part7RunResult {
  masterPhone: string;
  imranPhone: string;
  messagesAnalyzed: number;
  extractedCount: number;
  ingestedLeadIds: string[];
  dispatchedCount: number;
  dryRun: boolean;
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
} = {}): Promise<Dh2Part7RunResult> {
  const dryRun = Boolean(options.dryRun);
  const limit = options.limit ?? 50;
  const intelService = new NinaPartnerIntelService(prisma as any);

  let threadMessages = options.messages || [];
  if (threadMessages.length === 0) {
    try {
      const dbMessages = await (prisma as any).nadiaMessage.findMany({
        where: {
          OR: [
            { fromNumber: { contains: '554206562' } },
            { toNumber: { contains: '554206562' } },
          ],
        },
        orderBy: { createdAt: 'desc' },
        take: 200,
      });
      threadMessages = (dbMessages || []).map((m: any) => ({
        sender: m.fromNumber || 'Agent Imran',
        text: m.body || m.text || '',
        timestamp: m.createdAt ? new Date(m.createdAt).toISOString() : undefined,
      }));
    } catch {
      threadMessages = [];
    }
  }

  const analysis = intelService.analyzePartnerMessages(
    threadMessages,
    'Agent Imran',
    DH2_PART7_IMRAN_PHONE
  );

  let ingestedLeadIds: string[] = [];
  if (analysis.extractedLeads.length > 0) {
    try {
      const ingested = await intelService.ingestExtractedLeads(analysis);
      ingestedLeadIds = ingested.leadIds;
    } catch {
      // non-fatal if DB unavailable in test/dry-run
    }
  }

  const recipients = analysis.extractedLeads
    .filter(l => Boolean(l.phoneE164))
    .slice(0, limit)
    .map(l => ({
      phone: l.phoneE164!,
      email: l.email,
      ownerName: l.ownerName || 'Property Owner',
      cluster: l.cluster || 'DAMAC Hills 2',
      customMessage:
        `Assalamu Alaikum / Hello ${l.ownerName || 'Owner'},\n` +
        `Greetings from White Caves Real Estate (DAMAC Hills 2 Specialist Desk).\n` +
        `We are checking in regarding your property in ${l.cluster || 'DAMAC Hills 2'} — ` +
        `is it currently available for rent or sale? Please let us know so we can match it with our active clients.`,
    }));

  if (!dryRun) {
    process.env.LINDA_OUTREACH_PAUSED = 'false';
  }
  campaignTelemetryCollector.updatePart('part7', { status: 'RUNNING' });

  const dispatchResult =
    recipients.length > 0
      ? await executeLindaOutreachHelper(lindaMultiSimPool, {
          recipients,
          dryRun,
          overrideQuietHours: Boolean(options.overrideQuietHours),
          campaignId: DH2_PART7_CAMPAIGN_ID,
        })
      : { dispatched: 0, sent: 0 };

  return {
    masterPhone: DH2_PART7_MASTER_PHONE,
    imranPhone: DH2_PART7_IMRAN_PHONE,
    messagesAnalyzed: threadMessages.length,
    extractedCount: analysis.extractedLeads.length,
    ingestedLeadIds,
    dispatchedCount: dispatchResult.dispatched ?? dispatchResult.sent ?? 0,
    dryRun,
    recipients: recipients.map(r => ({
      phone: r.phone,
      email: r.email,
      ownerName: r.ownerName,
      cluster: r.cluster,
    })),
  };
}
