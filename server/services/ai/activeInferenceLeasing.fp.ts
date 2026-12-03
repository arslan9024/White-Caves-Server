/**
 * activeInferenceLeasing.fp.ts — Pure FP module (AEG-046)
 *
 * Active Inference & Predictive Leasing Engine.
 * Stateless — no I/O, no side effects.
 *
 * Scores upcoming leasing triggers:
 * 1. 90-Day RERA Renewal Predictor: Flags leases approaching the 90–105 day
 *    RERA notice window and prepares landlord/tenant outreach actions.
 * 2. Vacancy & Price-Drift Detector: Flags vacant units stale > 14 days
 *    and recommends optimal rent/cheque adjustments.
 */

import {
  calculateNoticeDeadline,
  calculateRentIncrease,
  type RentIncreaseSlab,
} from '../compliance/reraRenewalMath.fp';

export type ActiveLeaseSnapshot = {
  leaseId: string;
  unitId: string;
  community: string;
  ejariExpiryDate: string; // YYYY-MM-DD
  currentRentAed: number;
  marketRentAed: number;
  tenantName: string;
  landlordName: string;
};

export type RenewalTriggerAlert = {
  type: 'RERA_RENEWAL_WINDOW';
  leaseId: string;
  unitId: string;
  community: string;
  daysUntilNoticeDeadline: number;
  noticeDeadlineDate: string;
  applicableSlab: RentIncreaseSlab;
  maxNewRentAed: number;
  urgencyScore: number; // 0-100
  recommendedAction: string;
};

export type VacantUnitSnapshot = {
  unitId: string;
  community: string;
  bedrooms: number;
  askingRentAed: number;
  marketRentAed: number;
  chequesAccepted: number; // 1-4
  daysVacant: number;
};

export type VacancyPriceDriftAlert = {
  type: 'VACANCY_PRICE_DRIFT';
  unitId: string;
  community: string;
  daysVacant: number;
  currentAskingAed: number;
  recommendedRentAed: number;
  recommendedCheques: number;
  urgencyScore: number; // 0-100
  recommendedAction: string;
};

export type ActiveInferenceDigest = {
  renewalAlerts: RenewalTriggerAlert[];
  vacancyAlerts: VacancyPriceDriftAlert[];
  totalAlerts: number;
};

const RERA_WINDOW_BUFFER_DAYS = 15; // 90 to 105 days before expiry => 0 to 15 days before 90-day deadline
const STALE_VACANCY_DAYS = 14;

/**
 * Predict RERA 90-day renewal triggers for active leases.
 * Flags leases within 0–15 days of the 90-day notice deadline (90–105 days before expiry)
 * as well as recently missed deadlines (up to -7 days) for immediate escalation.
 */
export function predictReraRenewalTriggers(
  leases: ActiveLeaseSnapshot[],
  asOfDateStr?: string,
): RenewalTriggerAlert[] {
  const alerts: RenewalTriggerAlert[] = [];

  for (const lease of leases) {
    const notice = calculateNoticeDeadline(lease.ejariExpiryDate, asOfDateStr);
    const inUpcomingWindow =
      notice.daysUntilDeadline >= -7 &&
      notice.daysUntilDeadline <= RERA_WINDOW_BUFFER_DAYS;

    if (!inUpcomingWindow) continue;

    const increase = calculateRentIncrease(
      lease.currentRentAed,
      lease.marketRentAed,
    );

    const urgencyScore =
      notice.daysUntilDeadline < 0
        ? 100
        : Math.max(
            60,
            Math.min(99, 100 - notice.daysUntilDeadline * 2),
          );

    const actionPrefix =
      notice.daysUntilDeadline < 0
        ? 'URGENT: RERA 90-day notice deadline passed.'
        : `Prepare RERA 90-day renewal notice (due ${notice.noticeDeadlineDate}).`;

    const rentNote =
      increase.applicableSlab > 0
        ? ` Eligible for +${increase.applicableSlab}% (max AED ${increase.maxNewRentAed.toLocaleString()}).`
        : ' 0% RERA slab — propose renewal at current rent.';

    alerts.push({
      type: 'RERA_RENEWAL_WINDOW',
      leaseId: lease.leaseId,
      unitId: lease.unitId,
      community: lease.community,
      daysUntilNoticeDeadline: notice.daysUntilDeadline,
      noticeDeadlineDate: notice.noticeDeadlineDate,
      applicableSlab: increase.applicableSlab,
      maxNewRentAed: increase.maxNewRentAed,
      urgencyScore,
      recommendedAction: `${actionPrefix}${rentNote}`,
    });
  }

  return alerts.sort((a: any, b: any) => b.urgencyScore - a.urgencyScore);
}

/**
 * Detect vacant units stale > 14 days and recommend rent/cheque adjustments.
 */
export function detectVacancyPriceDrift(
  units: VacantUnitSnapshot[],
): VacancyPriceDriftAlert[] {
  const alerts: VacancyPriceDriftAlert[] = [];

  for (const unit of units) {
    if (unit.daysVacant <= STALE_VACANCY_DAYS) continue;

    const overMarketPct =
      unit.marketRentAed > 0
        ? ((unit.askingRentAed - unit.marketRentAed) / unit.marketRentAed) * 100
        : 0;

    // Suggest 3-5% price trim if stale > 14 days and at/above market, or align to market
    const trimFactor = unit.daysVacant > 30 ? 0.95 : 0.97;
    const targetRent =
      overMarketPct > 2
        ? Math.round(unit.marketRentAed)
        : Math.round(unit.askingRentAed * trimFactor);

    const recommendedCheques =
      unit.chequesAccepted < 4 ? Math.min(4, unit.chequesAccepted + 1) : 4;

    const urgencyScore = Math.min(100, 50 + unit.daysVacant);

    alerts.push({
      type: 'VACANCY_PRICE_DRIFT',
      unitId: unit.unitId,
      community: unit.community,
      daysVacant: unit.daysVacant,
      currentAskingAed: unit.askingRentAed,
      recommendedRentAed: targetRent,
      recommendedCheques,
      urgencyScore,
      recommendedAction: `Vacant ${unit.daysVacant}d: adjust asking from AED ${unit.askingRentAed.toLocaleString()} to AED ${targetRent.toLocaleString()} and allow ${recommendedCheques} cheques.`,
    });
  }

  return alerts.sort((a: any, b: any) => b.urgencyScore - a.urgencyScore);
}

/**
 * Run full Active Inference digest across active leases and vacant units.
 */
export function runActiveInferenceLeasing(
  leases: ActiveLeaseSnapshot[],
  vacantUnits: VacantUnitSnapshot[],
  asOfDateStr?: string,
): ActiveInferenceDigest {
  const renewalAlerts = predictReraRenewalTriggers(leases, asOfDateStr);
  const vacancyAlerts = detectVacancyPriceDrift(vacantUnits);

  return {
    renewalAlerts,
    vacancyAlerts,
    totalAlerts: renewalAlerts.length + vacancyAlerts.length,
  };
}
