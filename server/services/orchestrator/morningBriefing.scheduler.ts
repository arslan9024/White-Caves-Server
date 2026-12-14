// server/services/orchestrator/morningBriefing.scheduler.ts (< 350 lines)
import { getPendingManualApprovalStep } from '../../domains/deal/deal.fp';
import type { DealSnapshot } from '../../domains/deal/deal.oop';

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

export function formatMorningBriefingText(
  activeDeals: readonly DealSnapshot[],
  auroraMs: number
): string {
  const actionLines = activeDeals
    .filter((d) => d.status !== 'COMPLETED')
    .map((d) => `- [${d.dealId}] (${d.track}): ${getPendingManualApprovalStep(d) ?? 'READY'}`);

  const header = `AEGIS V6.0 Morning Briefing | Aurora Euler Gate: PASS (${auroraMs}ms)`;
  if (actionLines.length === 0) {
    return `${header}\nAll active Sale (Form A/B/F) & Leasing contracts are up to date.`;
  }
  return `${header}\nPending Manual Party Approvals (${actionLines.length}):\n${actionLines.join('\n')}`;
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
