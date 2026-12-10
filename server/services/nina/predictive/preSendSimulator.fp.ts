/**
 * preSendSimulator.fp.ts
 * White Caves Real Estate LLC — AI Nina Pre-Send Reaction Simulator (AEG-042)
 *
 * Simulates how a specific lead archetype will react to a campaign runner's
 * proposed message before dispatch, adjusting tone and timing dynamically.
 */

import {
  ARCHETYPE_SENSITIVITY_MAP,
  type LeadArchetype,
  type RecommendedTone,
} from './predictiveAnalysis.constants.js';

export type SimulatedReaction =
  | 'POSITIVE_ENGAGEMENT'
  | 'PRICE_OR_CHEQUE_FRICTION'
  | 'LATENCY_GHOST_RISK'
  | 'OPT_OUT_RISK';

export interface PreSendSimulationInput {
  leadArchetype: LeadArchetype;
  proposedMessage: string;
  preferredLanguage?: 'EN' | 'AR';
  recentInboundCount?: number;
  lastInboundHoursAgo?: number;
  sendHourUtc?: number;
}

export interface PreSendSimulationResult {
  predictedReaction: SimulatedReaction;
  engagementProbability: number; // 0..100
  recommendedTone: RecommendedTone;
  shouldDelaySend: boolean;
  recommendedSendWindowUtc: readonly [number, number];
  adjustments: string[];
}

function countWords(text: string): number {
  const trimmed = text.trim();
  return trimmed.length === 0 ? 0 : trimmed.split(/\s+/).length;
}

/**
 * Pure FP simulator: predicts lead reaction and recommends tone/timing adjustments
 * before any frontline bot dispatches an outbound message.
 */
export function simulatePreSendReaction(input: PreSendSimulationInput): PreSendSimulationResult {
  const profile = ARCHETYPE_SENSITIVITY_MAP[input.leadArchetype];
  const adjustments: string[] = [];
  let score = 55;

  const wordCount = countWords(input.proposedMessage);
  if (wordCount > profile.maxIdealWordCount) {
    score -= 15;
    adjustments.push(
      `Trim message from ${wordCount} to <= ${profile.maxIdealWordCount} words for ${input.leadArchetype}.`
    );
  }

  let frictionHits = 0;
  for (const pattern of profile.frictionTriggers) {
    if (pattern.test(input.proposedMessage)) {
      frictionHits += 1;
    }
  }
  if (frictionHits > 0) {
    score -= frictionHits * 25;
    adjustments.push(`Remove ${frictionHits} friction trigger(s) incompatible with ${input.leadArchetype}.`);
  }

  let intentHits = 0;
  for (const pattern of profile.highIntentTriggers) {
    if (pattern.test(input.proposedMessage)) {
      intentHits += 1;
    }
  }
  if (intentHits > 0) {
    score += Math.min(25, intentHits * 10);
  }

  if (input.lastInboundHoursAgo !== undefined && input.lastInboundHoursAgo > 168) {
    score -= 12;
    adjustments.push('Lead has been quiet >7d; open with a soft value-add hook instead of a hard CTA.');
  }

  const [winStart, winEnd] = profile.optimalSendHoursUtc;
  const shouldDelaySend =
    input.sendHourUtc !== undefined && (input.sendHourUtc < winStart || input.sendHourUtc > winEnd);
  if (shouldDelaySend) {
    score -= 8;
    adjustments.push(`Defer send to optimal UTC window [${winStart}:00-${winEnd}:00].`);
  }

  const clampedScore = Math.max(0, Math.min(100, score));
  const recommendedTone: RecommendedTone =
    input.preferredLanguage === 'AR' ? 'FORMAL_AR' : profile.preferredTone;

  let predictedReaction: SimulatedReaction = 'POSITIVE_ENGAGEMENT';
  if (frictionHits > 0) {
    predictedReaction = 'PRICE_OR_CHEQUE_FRICTION';
  } else if (clampedScore < 30) {
    predictedReaction = 'OPT_OUT_RISK';
  } else if (clampedScore < 50) {
    predictedReaction = 'LATENCY_GHOST_RISK';
  }

  return {
    predictedReaction,
    engagementProbability: clampedScore,
    recommendedTone,
    shouldDelaySend,
    recommendedSendWindowUtc: profile.optimalSendHoursUtc,
    adjustments,
  };
}
