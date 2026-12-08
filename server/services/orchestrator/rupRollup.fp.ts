/**
 * Pure FP Roll-up & Lifecycle Guardrails for AEGIS V6.0 RUP Engine
 * Zero side-effects, <350 lines (AEG-042).
 */

export type RupTaskState = 'PENDING' | 'IN_PROGRESS' | 'VERIFIED' | 'FAILED' | 'ESCALATED';
export type WorkPackageState = 'IN_PROGRESS' | 'READY_FOR_REVIEW' | 'ESCALATED' | 'APPROVED';

export interface RupTaskSummary {
  status: RupTaskState;
}

export interface LeadClawbackInput {
  qualifiedAt: Date;
  now: Date;
  brokerTouchpoints: number;
  clawbackMinutesThreshold?: number;
}

/**
 * 9-to-1 Upward Roll-up:
 * - If any child task is FAILED or ESCALATED -> ESCALATED immediately.
 * - If all expected tasks (default 9) are VERIFIED -> READY_FOR_REVIEW.
 * - Otherwise -> IN_PROGRESS.
 */
export function computeWorkPackageRollup(
  tasks: readonly RupTaskSummary[],
  expectedTotal = 9,
): { status: WorkPackageState; verifiedCount: number } {
  const verifiedCount = tasks.filter((t) => t.status === 'VERIFIED').length;
  const hasFailure = tasks.some((t) => t.status === 'FAILED' || t.status === 'ESCALATED');

  if (hasFailure) {
    return { status: 'ESCALATED', verifiedCount };
  }
  if (tasks.length >= expectedTotal && verifiedCount === tasks.length) {
    return { status: 'READY_FOR_REVIEW', verifiedCount };
  }
  return { status: 'IN_PROGRESS', verifiedCount };
}

/**
 * Finance & VAT Gate (SUP-FN-05):
 * A deal cannot be marked CLOSED_PAID unless it is currently PENDING_COLLECTION,
 * has a VAT invoice issued, and payment is cleared.
 */
export function canUnlockClosedPaid(input: {
  masterStatus: string;
  vatInvoiceIssued: boolean;
  paymentCleared: boolean;
}): boolean {
  return (
    input.masterStatus === 'PENDING_COLLECTION' &&
    input.vatInvoiceIssued === true &&
    input.paymentCleared === true
  );
}

/**
 * 120-Minute "Bounced Lead" Clawback:
 * If a human broker logs 0 touchpoints within 120 minutes of SQL_QUALIFIED handoff,
 * claw the lead back to Diana.
 */
export function shouldClawbackLeadToDiana(input: LeadClawbackInput): boolean {
  const thresholdMs = (input.clawbackMinutesThreshold ?? 120) * 60 * 1000;
  const elapsedMs = input.now.getTime() - input.qualifiedAt.getTime();
  return input.brokerTouchpoints === 0 && elapsedMs >= thresholdMs;
}

/**
 * RERA Trakheesi 48-Hour Auto-Pause:
 * Pause portal XML syndication 48 hours before permit expiry to prevent DLD fines.
 */
export function shouldPauseTrakheesiSyndication(permitExpiresAt: Date, now: Date): boolean {
  const fortyEightHoursMs = 48 * 60 * 60 * 1000;
  return permitExpiresAt.getTime() - now.getTime() <= fortyEightHoursMs;
}

/**
 * RERA Renewal T-120 Trigger:
 * Auto-spawn renewal RUP tasks 120 days before Ejari expiry.
 */
export function shouldSpawnReraRenewal(ejariExpiresAt: Date, now: Date): boolean {
  const oneTwentyDaysMs = 120 * 24 * 60 * 60 * 1000;
  return ejariExpiresAt.getTime() - now.getTime() <= oneTwentyDaysMs;
}
