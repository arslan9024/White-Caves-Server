import { EventEmitter } from 'node:events';

export type CampaignPartStatus = 'RUNNING' | 'PAUSED' | 'STALLED' | 'COMPLETED' | 'IDLE';

export interface CampaignPartTelemetry {
  partId: string;
  campaignId: string;
  status: CampaignPartStatus;
  total: number;
  queued: number;
  sent: number;
  delivered: number;
  replied: number;
  failed: number;
  skippedInvalidJid: number;
  lastSentAt: string | null;
  nextSendEtaSec: number | null;
  lastError: string | null;
}

export interface CampaignTelemetrySnapshot {
  whatsappConnected: boolean;
  updatedAt: string;
  parts: {
    part1: CampaignPartTelemetry;
    part6: CampaignPartTelemetry;
    part7: CampaignPartTelemetry;
    part8: CampaignPartTelemetry;
    part9: CampaignPartTelemetry;
    part10: CampaignPartTelemetry;
    [key: string]: CampaignPartTelemetry;
  };
}

function createDefaultPart(partId: string, campaignId: string): CampaignPartTelemetry {
  return {
    partId,
    campaignId,
    status: 'IDLE',
    total: 0,
    queued: 0,
    sent: 0,
    delivered: 0,
    replied: 0,
    failed: 0,
    skippedInvalidJid: 0,
    lastSentAt: null,
    nextSendEtaSec: null,
    lastError: null,
  };
}

export class CampaignTelemetryCollector extends EventEmitter {
  private whatsappConnected = false;
  private parts: Record<string, CampaignPartTelemetry> = {
    part1: createDefaultPart('part-1-discovery-greeting', 'camp-damac-hills-2'),
    part6: createDefaultPart('part-6-followup-nurture', 'camp-damac-hills-2-part6'),
    part7: createDefaultPart('part-7-imran-master-sync', 'camp-damac-hills-2-part7'),
    part8: createDefaultPart('part-8-imran-outreach', 'camp-damac-hills-2-part8'),
    part9: createDefaultPart('part-9-availability-check', 'camp-damac-hills-2-part9'),
    part10: createDefaultPart('part-10-price-budget', 'camp-damac-hills-2-part10'),
  };

  setWhatsappConnected(connected: boolean): void {
    if (this.whatsappConnected !== connected) {
      this.whatsappConnected = connected;
      this.emitUpdate();
    }
  }

  resolvePartKey(campaignIdOrPart?: string): string {
    const raw = String(campaignIdOrPart || '').toLowerCase();
    if (raw.includes('part-10') || raw.includes('part10') || raw === '10') return 'part10';
    if (raw.includes('part-9') || raw.includes('part9') || raw === '9') return 'part9';
    if (raw.includes('part-8') || raw.includes('part8') || raw === '8') return 'part8';
    if (raw.includes('part-7') || raw.includes('part7') || raw === '7') return 'part7';
    if (raw.includes('part-6') || raw.includes('part6') || raw === '6') return 'part6';
    if (raw.includes('part-1') || raw.includes('part1') || raw === '1' || raw === 'camp-damac-hills-2') {
      return 'part1';
    }
    return raw || 'part1';
  }

  updatePart(campaignIdOrPart: string, patch: Partial<CampaignPartTelemetry>): CampaignPartTelemetry {
    const key = this.resolvePartKey(campaignIdOrPart);
    const current =
      this.parts[key] ??
      createDefaultPart(patch.partId || key, patch.campaignId || campaignIdOrPart);
    const next: CampaignPartTelemetry = {
      ...current,
      ...patch,
    };
    this.parts[key] = next;
    this.emitUpdate();
    return next;
  }

  recordSend(campaignIdOrPart: string, nextSendEtaSec: number | null = null): void {
    const key = this.resolvePartKey(campaignIdOrPart);
    const current = this.parts[key] ?? createDefaultPart(key, campaignIdOrPart);
    this.updatePart(key, {
      status: 'RUNNING',
      sent: current.sent + 1,
      delivered: current.delivered + 1,
      queued: Math.max(0, current.queued - 1),
      lastSentAt: new Date().toISOString(),
      nextSendEtaSec,
      lastError: null,
    });
  }

  recordReply(campaignIdOrPart: string): void {
    const key = this.resolvePartKey(campaignIdOrPart);
    const current = this.parts[key] ?? createDefaultPart(key, campaignIdOrPart);
    this.updatePart(key, {
      replied: current.replied + 1,
    });
  }

  recordFailure(campaignIdOrPart: string, errorMessage: string, isInvalidJid = false): void {
    const key = this.resolvePartKey(campaignIdOrPart);
    const current = this.parts[key] ?? createDefaultPart(key, campaignIdOrPart);
    this.updatePart(key, {
      failed: isInvalidJid ? current.failed : current.failed + 1,
      skippedInvalidJid: isInvalidJid ? current.skippedInvalidJid + 1 : current.skippedInvalidJid,
      queued: Math.max(0, current.queued - 1),
      lastError: errorMessage,
    });
  }

  getSnapshot(): CampaignTelemetrySnapshot {
    return {
      whatsappConnected: this.whatsappConnected,
      updatedAt: new Date().toISOString(),
      parts: {
        part1: { ...this.parts.part1 },
        part6: { ...this.parts.part6 },
        ...Object.fromEntries(
          Object.entries(this.parts).map(([k, v]: any) => [k, { ...v }])
        ),
      },
    };
  }

  private emitUpdate(): void {
    this.emit('update', this.getSnapshot());
  }
}

export const campaignTelemetryCollector = new CampaignTelemetryCollector();
