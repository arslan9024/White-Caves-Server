import { loadSentLedger, getTodayGstDate } from '../nina/dh2Part1SentLedger.js';
import { isWithinDubaiQuietHours } from './campaignGuardrails.fp.js';
import { lindaMultiSimPool } from './LindaMultiSimPoolService.js';
import { getOutboxSummary } from './campaignOutbox.service.js';
import { campaignTelemetryCollector } from './campaignTelemetryCollector.service.js';

export type Dh2PartNumber = '1' | '6' | '7' | '8';

export interface Dh2PartDiagnostic {
  part: Dh2PartNumber;
  campaignId: string;
  partId: string;
  status: 'active' | 'paused' | 'stalled' | 'idle';
  queued: number;
  sent: number;
  failed: number;
  skippedInvalidJid: number;
  lastSentAt: string | null;
  nextSendEta: string | null;
  senderSimPhone: string | null;
  lastError: string | null;
}

export function resolveDh2Part(partParam: string): Dh2PartNumber {
  const normalized = String(partParam || '').trim().toLowerCase();
  if (normalized === '8' || normalized === 'part8' || normalized === 'part-8') {
    return '8';
  }
  if (normalized === '7' || normalized === 'part7' || normalized === 'part-7') {
    return '7';
  }
  if (normalized === '6' || normalized === 'part6' || normalized === 'part-6') {
    return '6';
  }
  return '1';
}

export function getCampaignIdForPart(part: Dh2PartNumber): string {
  if (part === '8') return 'camp-damac-hills-2-part8';
  if (part === '7') return 'camp-damac-hills-2-part7';
  return part === '6' ? 'camp-damac-hills-2-part6' : 'camp-damac-hills-2';
}

export function getPartIdForPart(part: Dh2PartNumber): string {
  if (part === '8') return 'part-8-imran-outreach';
  if (part === '7') return 'part-7-imran-master-sync';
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
  const globalOutreachPaused = process.env.LINDA_OUTREACH_PAUSED !== 'false';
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
    const failedEntries = ledgerEntries.filter((e: any) => e.status !== 'sent');
    const lastSentEntry = sentEntries[sentEntries.length - 1] as any;
    const lastFailedEntry = failedEntries[failedEntries.length - 1] as any;

    const telemetryKey =
      part === '8' ? 'part8' : part === '7' ? 'part7' : part === '6' ? 'part6' : 'part1';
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
      skippedInvalidJid,
      lastSentAt: lastSentEntry?.sentAt || lastSentEntry?.timestamp || null,
      nextSendEta,
      senderSimPhone:
        lastSentEntry?.senderSimPhone ||
        lastSentEntry?.simPhone ||
        connectedSims[0]?.phoneNumber ||
        null,
      lastError:
        connectedSims.length === 0
          ? 'No Hunter SIMs connected'
          : lastFailedEntry?.error || null,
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
    .filter((e: any) => (mode === 'retry-failed' ? e.status !== 'sent' : e.status !== 'sent'))
    .slice(0, max)
    .map((e: any) => ({
      phone: e.recipientPhone || e.phone || '',
      ownerName: e.ownerName,
      cluster: e.cluster,
      unitRef: e.unit || e.unitRef,
    }))
    .filter((r: any) => Boolean(r.phone));
}
