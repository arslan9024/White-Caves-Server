/**
 * supervisoryOrchestration.constants.ts
 * White Caves Real Estate LLC — AI Nina Supervisory Orchestration Constants (AEG-057)
 */

export type FrontlineAgentRole =
  | 'CAMPAIGN_RUNNER'
  | 'LEASING_BOT'
  | 'SENIOR_CLOSER'
  | 'NINA_EXECUTIVE';

export const SUPERVISORY_THRESHOLDS = {
  HIGH_VALUE_DEAL_AED: 2_000_000,
  TAKEOVER_INTENT_SCORE: 75,
  SILENT_COACH_INTENT_SCORE: 45,
  ESCALATE_CLOSER_INTENT_SCORE: 65,
} as const;
