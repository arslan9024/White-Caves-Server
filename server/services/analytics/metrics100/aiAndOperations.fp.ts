const safeDiv = (num: number, den: number): number => (den <= 0 ? 0 : num / den);

export const calcAgenticAutonomyRatePct = (
  fullyAutonomousTasks: number,
  totalRupTasks: number
): number => safeDiv(fullyAutonomousTasks, totalRupTasks) * 100;

export const calcHitlEscalationRatePct = (humanReviewedDrafts: number, totalAiDrafts: number): number =>
  safeDiv(humanReviewedDrafts, totalAiDrafts) * 100;

export const calcZeroTouchOnboardingRatePct = (
  ocrKycAutoVerified: number,
  newLandlords: number
): number => safeDiv(ocrKycAutoVerified, newLandlords) * 100;

export const calcSopAdherenceScorePct = (compliantRupSteps: number, executedSteps: number): number =>
  safeDiv(compliantRupSteps, executedSteps) * 100;

export const calcKpiAttainmentPct = (actualValue: number, targetValue: number): number =>
  safeDiv(actualValue, targetValue) * 100;

export const calcOkrProgressScore = (keyResultCompletionDecimals: readonly number[]): number =>
  keyResultCompletionDecimals.length === 0
    ? 0
    : keyResultCompletionDecimals.reduce((sum, v) => sum + v, 0) / keyResultCompletionDecimals.length;

export const calcRaciClarityIndexPct = (
  workflowsWithSingleAccountableOwner: number,
  totalWorkflows: number
): number => safeDiv(workflowsWithSingleAccountableOwner, totalWorkflows) * 100;

export const calcBottleneckStageDelayHours = (stageAvgDurationsHours: readonly number[]): number =>
  stageAvgDurationsHours.length === 0 ? 0 : Math.max(...stageAvgDurationsHours);

export const calcTechnicalDebtRatioPct = (
  oversizedOrDebtFiles: number,
  totalSourceFiles: number
): number => safeDiv(oversizedOrDebtFiles, totalSourceFiles) * 100;

export const calcSsotSyncIntegrityPct = (
  schemaValidSyncedRecords: number,
  totalRecords: number
): number => safeDiv(schemaValidSyncedRecords, totalRecords) * 100;

export const calcIdempotencyReplaySafetyPct = (
  safelyDeduplicatedCalls: number,
  duplicateWebhookCalls: number
): number => (duplicateWebhookCalls <= 0 ? 100 : (safelyDeduplicatedCalls / duplicateWebhookCalls) * 100);

export const calcAiGuardrailBlockRatePct = (
  blockedPolicyViolations: number,
  totalOutboundAiMsgs: number
): number => safeDiv(blockedPolicyViolations, totalOutboundAiMsgs) * 100;

export const calcTelemetryUptimePct = (totalMinutes: number, downtimeMinutes: number): number =>
  safeDiv(totalMinutes - downtimeMinutes, totalMinutes) * 100;

export const calcAsyncThroughputMultiplier = (
  afterHoursAiClosedDeals: number,
  businessHoursDeals: number
): number =>
  businessHoursDeals <= 0 ? 1 : (afterHoursAiClosedDeals + businessHoursDeals) / businessHoursDeals;

export const calcForceMultiplier112108 = (
  totalDailyOutputUnits: number,
  humanStaffCount: number
): number => safeDiv(totalDailyOutputUnits, humanStaffCount);
