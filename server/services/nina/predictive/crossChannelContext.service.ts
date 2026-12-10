import { PrismaClient } from '@prisma/client';
import {
  stitchCrossChannelMemory,
  type CommunicationChannel,
  type RawChannelEvent,
  type UnifiedLeadTimeline,
} from './crossChannelMemoryStitcher.fp.js';

const prisma = new PrismaClient();

export interface CrossChannelContextInput {
  leadId: string;
  phone?: string;
  channel: CommunicationChannel;
  body: string;
  actorName?: string;
  googleContactNotes?: string;
}

export async function buildUnifiedLeadContext(
  input: CrossChannelContextInput
): Promise<UnifiedLeadTimeline> {
  const rawEvents: RawChannelEvent[] = [
    {
      id: `live-${Date.now()}`,
      channel: input.channel,
      direction: 'INBOUND',
      body: input.body,
      timestamp: new Date(),
      actorName: input.actorName,
    },
  ];

  if (input.googleContactNotes && input.googleContactNotes.trim()) {
    rawEvents.push({
      id: `gcontact-${input.leadId}`,
      channel: 'EMAIL',
      direction: 'OUTBOUND',
      body: input.googleContactNotes.trim(),
      timestamp: new Date(Date.now() - 60_000),
      actorName: 'GoogleContacts',
    });
  }

  try {
    const deals = await prisma.dealLifecycle.findMany({
      where: { leadId: input.leadId },
      select: { id: true, dealId: true, currentStage: true, masterStatus: true, updatedAt: true },
      orderBy: { updatedAt: 'desc' },
      take: 5,
    });
    for (const deal of deals) {
      rawEvents.push({
        id: `deal-${deal.id}`,
        channel: 'EMAIL',
        direction: 'OUTBOUND',
        body: `Deal ${deal.dealId} (${deal.masterStatus} / ${deal.currentStage})`,
        timestamp: deal.updatedAt,
        actorName: 'CRM Deal Lifecycle',
      });
    }
  } catch {
    // Non-fatal in unit tests or when DB is unavailable
  }

  return stitchCrossChannelMemory(input.leadId, rawEvents);
}
