/**
 * crossChannelMemoryStitcher.fp.ts
 * White Caves Real Estate LLC — AI Nina Cross-Channel Memory Stitcher (AEG-042)
 *
 * Merges WhatsApp threads, email chains, and voice transcripts into a single
 * unified chronological lead timeline so Nina sees the complete negotiation arc.
 */

export type CommunicationChannel = 'WHATSAPP' | 'EMAIL' | 'VOICE_TRANSCRIPT';

export interface RawChannelEvent {
  id: string;
  channel: CommunicationChannel;
  direction: 'INBOUND' | 'OUTBOUND';
  body: string;
  timestamp: Date | string | number;
  actorName?: string;
}

export interface StitchedTimelineEvent {
  id: string;
  channel: CommunicationChannel;
  direction: 'INBOUND' | 'OUTBOUND';
  body: string;
  epochMs: number;
  channelSwitchedFrom?: CommunicationChannel;
  actorName?: string;
}

export interface UnifiedLeadTimeline {
  leadId: string;
  events: StitchedTimelineEvent[];
  channelsUsed: CommunicationChannel[];
  channelSwitchCount: number;
  lastChannel: CommunicationChannel | null;
  totalTurns: number;
}

function toEpochMs(ts: Date | string | number): number {
  if (ts instanceof Date) return ts.getTime();
  if (typeof ts === 'number') return ts < 1e12 ? ts * 1000 : ts;
  const parsed = Date.parse(ts);
  return Number.isNaN(parsed) ? 0 : parsed;
}

/**
 * Pure FP stitcher: normalizes, deduplicates, and chronologically merges
 * multi-channel events into a unified negotiation timeline.
 */
export function stitchCrossChannelMemory(
  leadId: string,
  rawEvents: RawChannelEvent[]
): UnifiedLeadTimeline {
  const seenKeys = new Set<string>();
  const normalized: StitchedTimelineEvent[] = [];

  for (const ev of rawEvents) {
    const trimmed = ev.body.trim();
    if (!trimmed) continue;
    const epochMs = toEpochMs(ev.timestamp);
    const dedupKey = `${ev.channel}:${ev.direction}:${epochMs}:${trimmed.slice(0, 40)}`;
    if (seenKeys.has(dedupKey)) continue;
    seenKeys.add(dedupKey);

    normalized.push({
      id: ev.id,
      channel: ev.channel,
      direction: ev.direction,
      body: trimmed,
      epochMs,
      actorName: ev.actorName,
    });
  }

  normalized.sort((a, b) => a.epochMs - b.epochMs);

  let channelSwitchCount = 0;
  const channelsSet = new Set<CommunicationChannel>();
  let prevChannel: CommunicationChannel | undefined;

  for (const item of normalized) {
    channelsSet.add(item.channel);
    if (prevChannel && prevChannel !== item.channel) {
      item.channelSwitchedFrom = prevChannel;
      channelSwitchCount += 1;
    }
    prevChannel = item.channel;
  }

  return {
    leadId,
    events: normalized,
    channelsUsed: Array.from(channelsSet),
    channelSwitchCount,
    lastChannel: normalized.length > 0 ? normalized[normalized.length - 1].channel : null,
    totalTurns: normalized.length,
  };
}
