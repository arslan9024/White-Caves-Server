// server/services/orchestrator/morningBriefing.scheduler.ts (< 350 lines)
import { getPendingManualApprovalStep } from '../../domains/deal/deal.fp';
import type { DealSnapshot } from '../../domains/deal/deal.oop';
import {
  applyTrakheesiGate,
  maskListingId,
  type TrakheesiListingInput,
} from '../compliance/trakheesiGate.fp.js';
import { whatsAppFleetPersistenceService } from '../whatsapp/WhatsAppFleetPersistenceService.js';
import { EVENT_LOG_RETENTION_DAYS } from '../whatsapp/fleetPersistence.fp.js';

export function isWithinDubaiQuietHours(utcDate: Date = new Date()): boolean {
  const dubaiHour = Number(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Dubai',
      hour: '2-digit',
      hour12: false,
    }).format(utcDate)
  );
  return dubaiHour >= 8 && dubaiHour < 21;
}

export function formatTrakheesiAlertsSection(
  listings: readonly TrakheesiListingInput[],
  now: Date = new Date()
): string[] {
  if (listings.length === 0) return [];
  const { morningBriefingAlerts } = applyTrakheesiGate([...listings], now);
  return morningBriefingAlerts.map((alert) => {
    const days = alert.daysRemaining === null ? 'N/A' : `${alert.daysRemaining}d`;
    return `- [${maskListingId(alert.listingId)}] ${alert.reason} (${days})`;
  });
}

export function formatMorningBriefingText(
  activeDeals: readonly DealSnapshot[],
  auroraMs: number,
  listings: readonly TrakheesiListingInput[] = [],
  now: Date = new Date()
): string {
  const actionLines = activeDeals
    .filter((d) => d.status !== 'COMPLETED')
    .map((d) => `- [${d.dealId}] (${d.track}): ${getPendingManualApprovalStep(d) ?? 'READY'}`);
  const trakheesiLines = formatTrakheesiAlertsSection(listings, now);

  const header = `AEGIS V6.0 Morning Briefing | Aurora Euler Gate: PASS (${auroraMs}ms)`;
  if (actionLines.length === 0 && trakheesiLines.length === 0) {
    return `${header}\nAll active Sale (Form A/B/F) & Leasing contracts are up to date.`;
  }
  const sections: string[] = [header];
  if (actionLines.length > 0) {
    sections.push(`Pending Manual Party Approvals (${actionLines.length}):\n${actionLines.join('\n')}`);
  }
  if (trakheesiLines.length > 0) {
    sections.push(`Trakheesi & RERA 90-Day Alerts (${trakheesiLines.length}):\n${trakheesiLines.join('\n')}`);
  }
  return sections.join('\n');
}

export interface FleetMorningSummary {
  readonly coldRepliesOnHunters: number;
  readonly warmShiftedToMaster: number;
  readonly hotNegotiations: number;
  readonly simsInProbation: number;
}

export function formatMasterFleetMorningBriefing(summary: FleetMorningSummary): string {
  return [
    'AEGIS V6.0 Fleet Briefing -> Primary Master (+971505760056)',
    `- 24h COLD replies on Hunter SIMs: ${summary.coldRepliesOnHunters}`,
    `- WARM inventory/leads shifted to Master: ${summary.warmShiftedToMaster}`,
    `- HOT negotiations & KYC/DLD docs: ${summary.hotNegotiations}`,
    `- SIMs in probation/vault: ${summary.simsInProbation}`,
  ].join('\n');
}

export async function runFleetLogMaintenancePrune(
  now: Date = new Date(),
  retentionDays: number = EVENT_LOG_RETENTION_DAYS,
): Promise<{ deletedCount: number; retentionDays: number }> {
  const deletedCount = await whatsAppFleetPersistenceService.pruneOldEventLogs(now, retentionDays);
  return { deletedCount, retentionDays };
}
