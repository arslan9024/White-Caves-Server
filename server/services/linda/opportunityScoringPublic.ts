import {
  type MessageContext,
  type LeadProfile,
  type OpportunityScore,
  NEGATIVE_SIGNALS,
  scoreUrgency,
  scoreBudget,
  scoreEngagement,
  scoreProjectInterest,
  scoreReadiness,
  hasNegativeSignals,
  scoreTier,
  recommendAction,
} from './opportunityScoring.js';

// ─── Public API ─────────────────────────────────────────────────────────────

/**
 * Score a WhatsApp message against a lead profile to determine opportunity quality.
 *
 * @example
 * const score = scoreOpportunity(
 *   { message: 'Hi I want to buy a villa ASAP, cash payment, budget AED 2.5M' },
 *   { dealType: 'buy', preferredAreas: ['DAMAC Hills 2'] }
 * );
 * // => { total: 87, tier: 'high', ... }
 */
export function scoreOpportunity(context: MessageContext, profile: LeadProfile = {}): OpportunityScore {
  if (hasNegativeSignals(context.message)) {
    return {
      total: 0,
      tier: 'cold',
      components: { urgency: 0, budget: 0, engagement: 0, projectInterest: 0, readiness: 0 },
      signals: ['Negative signal detected — lead opted out or expressed disinterest'],
      recommendedAction: 'Mark as disinterested and remove from active sequences',
      confidenceScore: 0.95,
    };
  }

  const components = {
    urgency: scoreUrgency(context.message, profile.timeline),
    budget: scoreBudget(context.message, profile.budgetMin, profile.budgetMax),
    engagement: scoreEngagement(context.message, context.previousMessages, profile.engagementCount),
    projectInterest: scoreProjectInterest(context.message, profile.preferredAreas),
    readiness: scoreReadiness(context.message, context.leadStage, profile.dealType),
  };

  const total = Math.min(
    components.urgency + components.budget + components.engagement + components.projectInterest + components.readiness,
    100
  );

  const signals: string[] = [];
  if (components.urgency >= 20) signals.push('High urgency detected');
  else if (components.urgency >= 10) signals.push('Medium urgency detected');

  if (components.budget >= 15) signals.push('Budget signals detected');
  if (components.projectInterest >= 10) signals.push('Project/area interest detected');
  if (components.engagement >= 15) signals.push('High engagement (detailed inquiry)');
  if (components.readiness >= 6) signals.push('Lead is in decision/offer stage');

  const tier = scoreTier(total);

  // Confidence is higher when multiple components contribute
  const activeComponents = Object.values(components).filter((v: any) => v > 0).length;
  const confidenceScore = Math.min(activeComponents / 5 + 0.2, 1);

  return {
    total,
    tier,
    components,
    signals,
    recommendedAction: recommendAction(tier, signals),
    confidenceScore,
  };
}

/**
 * Score multiple messages in bulk (e.g., for batch scoring a broadcast response list).
 */
export function scoreOpportunityBatch(
  items: Array<{ context: MessageContext; profile?: LeadProfile }>
): OpportunityScore[] {
  return items.map(({ context, profile }: any) => scoreOpportunity(context, profile ?? {}));
}

/**
 * Quick message classification without a full lead profile.
 * Useful for real-time classification of incoming WhatsApp messages.
 */
export function classifyMessage(message: string): {
  intent: 'enquiry' | 'objection' | 'request_info' | 'schedule_viewing' | 'make_offer' | 'complaint' | 'unknown';
  confidence: number;
  signals: string[];
} {
  const lower = message.toLowerCase();
  const signals: string[] = [];

  if (NEGATIVE_SIGNALS.some((s: any) => lower.includes(s))) {
    return { intent: 'objection', confidence: 0.9, signals: ['Negative/objection signal'] };
  }

  if (lower.includes('view') || lower.includes('visit') || lower.includes('appointment') || lower.includes('schedule')) {
    signals.push('Viewing/appointment request');
    return { intent: 'schedule_viewing', confidence: 0.85, signals };
  }

  if (lower.includes('offer') || lower.includes('mou') || lower.includes('sign') || lower.includes('proceed')) {
    signals.push('Offer/MOU signal');
    return { intent: 'make_offer', confidence: 0.8, signals };
  }

  if (lower.includes('problem') || lower.includes('issue') || lower.includes('complaint') || lower.includes('unhappy')) {
    signals.push('Complaint signal');
    return { intent: 'complaint', confidence: 0.75, signals };
  }

  if (lower.includes('send') || lower.includes('brochure') || lower.includes('details') || lower.includes('floor plan') || lower.includes('info')) {
    signals.push('Information request');
    return { intent: 'request_info', confidence: 0.7, signals };
  }

  if (lower.includes('interested') || lower.includes('looking') || lower.includes('want') || lower.includes('need') || lower.includes('buy') || lower.includes('rent')) {
    signals.push('Interest signal');
    return { intent: 'enquiry', confidence: 0.65, signals };
  }

  return { intent: 'unknown', confidence: 0.3, signals: [] };
}

