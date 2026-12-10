/**
 * microIntentScorer.fp.ts
 * White Caves Real Estate LLC — AI Nina Micro-Intent Scorer (AEG-042)
 *
 * Detects subtle behavioral shifts—response latency changes, cheque-count
 * hesitation, and service-charge queries—to flag hot or at-risk leads early.
 */

import {
  MICRO_INTENT_PATTERNS,
  MICRO_INTENT_THRESHOLDS,
  MICRO_INTENT_WEIGHTS,
} from './predictiveAnalysis.constants.js';

export type MicroIntentTier =
  | 'HOT_READY'
  | 'WARM_EVALUATING'
  | 'HESITANT_AT_RISK'
  | 'COLD_STALLED';

export interface InboundTurnSample {
  body: string;
  responseLatencyMinutes?: number;
}

export interface MicroIntentReport {
  score: number; // 0..100
  tier: MicroIntentTier;
  signals: string[];
  escalateToSeniorCloser: boolean;
}

/**
 * Pure FP scorer: evaluates a sequence of inbound turns and computes
 * Nina's micro-intent score and escalation recommendation.
 */
export function scoreMicroIntent(turns: InboundTurnSample[]): MicroIntentReport {
  if (turns.length === 0) {
    return {
      score: 0,
      tier: 'COLD_STALLED',
      signals: ['NO_INBOUND_TURNS'],
      escalateToSeniorCloser: false,
    };
  }

  let score = 30;
  const signals: string[] = [];

  // 1. Latency shift detection (compare latest vs prior)
  const latencies = turns
    .map((t) => t.responseLatencyMinutes)
    .filter((v): v is number => typeof v === 'number' && v >= 0);

  if (latencies.length >= 2) {
    const prev = latencies[latencies.length - 2];
    const curr = latencies[latencies.length - 1];
    if (curr < prev * 0.6) {
      score += MICRO_INTENT_WEIGHTS.LATENCY_IMPROVEMENT_BONUS;
      signals.push('RESPONSE_LATENCY_ACCELERATED');
    } else if (curr > prev * 2.0 && curr > 120) {
      score += MICRO_INTENT_WEIGHTS.LATENCY_DEGRADATION_PENALTY;
      signals.push('RESPONSE_LATENCY_SLOWED');
    }
  }

  // 2. Content micro-signals on latest turn
  const latestBody = turns[turns.length - 1].body.trim();
  if (MICRO_INTENT_PATTERNS.CHEQUE_HESITATION.test(latestBody)) {
    score += MICRO_INTENT_WEIGHTS.CHEQUE_HESITATION_SIGNAL;
    signals.push('CHEQUE_COUNT_HESITATION');
  }
  if (MICRO_INTENT_PATTERNS.SERVICE_CHARGE_QUERY.test(latestBody)) {
    score += MICRO_INTENT_WEIGHTS.SERVICE_CHARGE_QUERY_SIGNAL;
    signals.push('SERVICE_CHARGE_INQUIRY');
  }
  if (MICRO_INTENT_PATTERNS.STATUTORY_READINESS.test(latestBody)) {
    score += MICRO_INTENT_WEIGHTS.STATUTORY_TERM_SIGNAL;
    signals.push('STATUTORY_READINESS_MENTIONED');
  }
  if ((latestBody.match(/\?/g) || []).length >= 2) {
    score += MICRO_INTENT_WEIGHTS.MULTI_QUESTION_ENGAGEMENT;
    signals.push('MULTI_QUESTION_ENGAGEMENT');
  }
  if (MICRO_INTENT_PATTERNS.ONE_WORD_DISMISSAL.test(latestBody)) {
    score += MICRO_INTENT_WEIGHTS.ONE_WORD_REPLY_PENALTY;
    signals.push('ONE_WORD_DISMISSAL');
  }

  const clamped = Math.max(0, Math.min(100, score));
  let tier: MicroIntentTier = 'COLD_STALLED';
  if (clamped >= MICRO_INTENT_THRESHOLDS.HOT_READY) {
    tier = 'HOT_READY';
  } else if (clamped >= MICRO_INTENT_THRESHOLDS.WARM_EVALUATING) {
    tier = 'WARM_EVALUATING';
  } else if (clamped >= MICRO_INTENT_THRESHOLDS.HESITANT_AT_RISK) {
    tier = 'HESITANT_AT_RISK';
  }

  return {
    score: clamped,
    tier,
    signals,
    escalateToSeniorCloser: tier === 'HOT_READY',
  };
}
