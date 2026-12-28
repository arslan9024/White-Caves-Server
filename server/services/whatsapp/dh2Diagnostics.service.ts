import { loadSentLedger, getTodayGstDate } from '../nina/dh2Part1SentLedger.js';
import { isWithinDubaiQuietHours } from './campaignGuardrails.fp.js';
import { lindaMultiSimPool } from './LindaMultiSimPoolService.js';
import { getOutboxSummary } from './campaignOutbox.service.js';
import { campaignTelemetryCollector } from './campaignTelemetryCollector.service.js';
import { isRetryableDh2Entry } from './dh2FailureClassifier.fp.js';
import { isLindaOutreachPaused } from './lindaOutreachPauseState.js';

export type Dh2PartNumber = '1' | '2' | '6' | '7' | '8' | '9' | '10';

export interface Dh2PartDiagnostic {
  part: Dh2PartNumber;
  campaignId: string;
  partId: string;
  status: 'active' | 'paused' | 'stalled' | 'idle';
  queued: number;
  sent: number;
  failed: number;
  skippedHistory: number;
  noWhatsapp: number;
  dncSuppressed: number;
  skippedInvalidJid: number;
  lastSentAt: string | null;
  nextSendEta: string | null;
  senderSimPhone: string | null;
  lastError: string | null;
}

export function resolveDh2Part(partParam: string): Dh2PartNumber {
  const normalized = String(partParam || '').trim().toLowerCase();
  if (normalized === '10' || normalized === 'part10' || normalized === 'part-10') {
    return '10';
  }
  if (normalized === '9' || normalized === 'part9' || normalized === 'part-9') {
    return '9';
  }
  if (normalized === '8' || normalized === 'part8' || normalized === 'part-8') {
    return '8';
  }
  if (normalized === '7' || normalized === 'part7' || normalized === 'part-7') {
    return '7';
  }
  if (normalized === '6' || normalized === 'part6' || normalized === 'part-6') {
    return '6';
  }
  if (normalized === '2' || normalized === 'part2' || normalized === 'part-2') {
    return '2';
  }
  return '1';
}

export function getCampaignIdForPart(part: Dh2PartNumber): string {
  if (part === '10') return 'camp-damac-hills-2-part10';
  if (part === '9') return 'camp-damac-hills-2-part9';
  if (part === '8') return 'camp-damac-hills-2-part8';
  if (part === '7') return 'camp-damac-hills-2-part7';
  if (part === '2') return 'camp-damac-hills-2-part2';
  return part === '6' ? 'camp-damac-hills-2-part6' : 'camp-damac-hills-2';
}

export function getPartIdForPart(part: Dh2PartNumber): string {
  if (part === '10') return 'part-10-price-budget';
  if (part === '9') return 'part-9-availability-check';
  if (part === '8') return 'part-8-imran-outreach';
  if (part === '7') return 'part-7-imran-master-sync';
  if (part === '2') return 'part-2-ice-cold-greeting';
  return part === '6' ? 'part-6-followup-nurture' : 'part-1-discovery-greeting';
}

export async function diagnoseDh2Parts(parts: Dh2PartNumber[]): Promise<{
  todayGst: string;
  withinDubaiQuietHours: boolean;
  globalOutreachPaused: boolean;
  connectedSimsCount: number;
  totalSimsCount: number;
  parts: Record<string, Dh2PartDiagnostic>;
}> {
  const ledger = loadSentLedger();
  const todayGst = getTodayGstDate();
  const accounts = lindaMultiSimPool.listPoolAccounts();
  const connectedSims = accounts.filter((a: any) => a.isConnected);
  const globalOutreachPaused = isLindaOutreachPaused();
  const resultParts: Record<string, Dh2PartDiagnostic> = {};

  for (const part of parts) {
    const campaignId = getCampaignIdForPart(part);
    const partId = getPartIdForPart(part);
    const outbox = await getOutboxSummary(campaignId);

    const ledgerEntries =
      part === '1'
        ? ledger.entries
        : ledger.entries.filter((e: any) =>
            String(e.partId || '').includes(`part-${part}`)
          );

    const sentEntries = ledgerEntries.filter((e: any) => e.status === 'sent');
    const failedEntries = ledgerEntries.filter((e: any) => e.status === 'failed');
    const skippedHistoryEntries = ledgerEntries.filter((e: any) => e.status === 'skipped_history');
    const noWhatsappEntries = ledgerEntries.filter((e: any) => e.status === 'no_whatsapp');
    const dncSuppressedEntries = ledgerEntries.filter((e: any) => e.status === 'dnc_suppressed');
    const lastSentEntry = sentEntries[sentEntries.length - 1] as unknown as Record<string, any>;
    const lastFailedEntry = failedEntries[failedEntries.length - 1] as unknown as Record<string, any>;

    const telemetryKey = campaignTelemetryCollector.resolvePartKey(part);
    const telemetryPart = campaignTelemetryCollector.getSnapshot().parts[telemetryKey];
    const sent = Math.max(sentEntries.length, outbox.sent, telemetryPart?.sent ?? 0);
    const failed = Math.max(failedEntries.length, outbox.failed, telemetryPart?.failed ?? 0);
    let queued = Math.max(outbox.queued, telemetryPart?.queued ?? 0);
    if ((part === '7' || part === '8') && queued === 0) {
      try {
        const { prisma } = await import('../../database.js');
        const dbCount = await prisma.lead.count({
          where: {
            phone: { not: null },
            OR: [
              { source: { contains: 'part7', mode: 'insensitive' } },
              { source: { contains: 'imran', mode: 'insensitive' } },
            ],
          },
        });
        queued = Math.max(0, dbCount - sent - failed);
      } catch {
        // non-fatal if DB unavailable
      }
    }
    const skippedInvalidJid = outbox.skippedInvalidJid;
    let status: Dh2PartDiagnostic['status'] = 'idle';
    if (globalOutreachPaused || telemetryPart?.status === 'PAUSED') {
      status = 'paused';
    } else if (connectedSims.length === 0 || (failed > 0 && sent === 0)) {
      status = 'stalled';
    } else if (
      queued > 0 ||
      sent > 0 ||
      campaignTelemetryCollector.getSnapshot().parts?.[telemetryKey]?.status === 'RUNNING'
    ) {
      status = 'active';
    }

    const nextSendEta =
      status === 'active'
        ? new Date(Date.now() + 35_000).toISOString()
        : null;

    resultParts[`part${part}`] = {
      part,
      campaignId,
      partId,
      status,
      queued,
      sent,
      failed,
      skippedHistory: skippedHistoryEntries.length,
      noWhatsapp: noWhatsappEntries.length,
      dncSuppressed: dncSuppressedEntries.length,
      skippedInvalidJid,
      lastSentAt: lastSentEntry?.sentAt || lastSentEntry?.timestampIso || lastSentEntry?.timestamp || null,
      nextSendEta,
      senderSimPhone:
        lastSentEntry?.senderSimPhone ||
        lastSentEntry?.senderSim ||
        lastSentEntry?.simPhone ||
        connectedSims[0]?.phoneNumber ||
        null,
      lastError:
        connectedSims.length === 0
          ? 'No Hunter SIMs connected'
          : lastFailedEntry?.error ||
            lastFailedEntry?.reason ||
            (failed > 0 ? 'transient_transport_or_session_drop' : null),
    };
  }

  return {
    todayGst,
    withinDubaiQuietHours: isWithinDubaiQuietHours(),
    globalOutreachPaused,
    connectedSimsCount: connectedSims.length,
    totalSimsCount: accounts.length,
    parts: resultParts,
  };
}

export function getDh2PartRecipients(
  part: Dh2PartNumber,
  mode: 'retry-failed' | 'resume',
  limit = 20
): Array<{ phone: string; ownerName?: string; cluster?: string; unitRef?: string }> {
  const ledger = loadSentLedger();
  const numericLimit = Number(limit);
  const max = numericLimit <= 0 ? Number.MAX_SAFE_INTEGER : Math.max(1, numericLimit || 20);
  const entries =
    part === '1'
      ? ledger.entries
      : ledger.entries.filter((e: any) => String(e.partId || '').includes(`part-${part}`));

  return entries
    .filter((e: any) =>
      mode === 'retry-failed' ? isRetryableDh2Entry(e) : e.status !== 'sent'
    )
    .slice(0, max)
    .map((e: any) => ({
      phone: e.recipientPhone || e.phone || '',
      ownerName: e.ownerName,
      cluster: e.cluster,
      unitRef: e.unit || e.unitRef,
    }))
    .filter((r: any) => Boolean(r.phone));
}
