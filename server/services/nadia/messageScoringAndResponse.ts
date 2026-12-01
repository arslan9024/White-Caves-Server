import type { Sentiment } from './messageProcessor.js';

// ============================================================================
// LEAD SCORING
// ============================================================================

export interface ScoringFactor {
  messageCount?: number;
  intent?: string;
  sentiment?: Sentiment;
  hasPhone?: boolean;
  hoursActive?: number;
  responseTime?: number; // minutes
  entities?: string[];
}

/**
 * Calculate lead score based on engagement and intent signals
 * Returns score 0-100
 */
export function calculateLeadScore(factors: ScoringFactor): number {
  let score = 50; // Base score

  // Intent bonus
  const intentBonuses: Record<string, number> = {
    make_offer: 25,
    schedule_tour: 20,
    financing: 15,
    information_request: 10,
    property_search: 5,
    general_inquiry: 0,
    complaint: -5,
  };
  const intentBonus = intentBonuses[factors.intent || 'general_inquiry'] || 0;
  score += intentBonus;

  // Message frequency bonus
  if ((factors.messageCount || 0) > 15) score += 20;
  else if ((factors.messageCount || 0) > 10) score += 15;
  else if ((factors.messageCount || 0) > 5) score += 10;
  else if ((factors.messageCount || 0) > 3) score += 5;

  // Sentiment bonus
  if (factors.sentiment === 'positive') score += 15;
  else if (factors.sentiment === 'negative') score -= 10;

  // Phone presence bonus
  if (factors.hasPhone) score += 5;

  // Entities bonus (more specific = higher quality lead)
  const entityCount = (factors.entities || []).length;
  if (entityCount >= 3) score += 15;
  else if (entityCount === 2) score += 10;
  else if (entityCount === 1) score += 5;

  // Engagement bonus (if they're actively communicating)
  if ((factors.hoursActive || 0) < 1) score += 10; // Fast engagement
  else if ((factors.hoursActive || 0) < 24) score += 5;

  // Response time bonus (faster = better quality)
  if ((factors.responseTime || 0) < 5) score += 10;
  else if ((factors.responseTime || 0) < 15) score += 5;

  // Normalize to 0-100 range
  return Math.max(0, Math.min(100, score));
}

// ============================================================================
// BOT RESPONSE GENERATOR (For automated replies)
// ============================================================================

export interface BotResponseContext {
  intent: string;
  entities: string[];
  sentiment: Sentiment;
  customerName?: string;
}

/**
 * Generate bot response based on intent and entities
 * Used for mock automated responses
 */
export function generateBotResponse(context: BotResponseContext): string {
  const { intent, entities, customerName } = context;
  const greeting = customerName ? `Hi ${customerName}! ` : 'Hello! ';

  const responses: Record<string, string> = {
    property_search: `${greeting}I'd love to help you find the perfect property! To narrow down options, could you share:
    • Type of property (villa, apartment, townhouse)?
    • Preferred location?
    • Budget range?
    Looking forward to assisting you! 🏠`,

    schedule_tour: `${greeting}Great! I can help you schedule a property tour. Please let me know:
    • Which property interests you?
    • Your preferred date and time?
    • Any specific time that works best for you?
    I'll get that arranged right away! 📅`,

    information_request: `${greeting}Here's the information you're looking for! Would you like me to:
    • Provide detailed property specs?
    • Show you similar properties?
    • Schedule a viewing?
    • Connect you with a property specialist?
    Let me know how else I can help! ℹ️`,

    make_offer: `${greeting}Excellent! I'm excited about your interest. To move forward:
    • Let me connect you with our sales specialist
    • We'll discuss pricing and terms
    • Get your offer documented
    Our team will contact you within the next hour! 🎉`,

    financing: `${greeting}Great question! We offer flexible financing options. Our finance specialist can help with:
    • Mortgage/loan options
    • Payment plans
    • EMI calculations
    • ROI projections
    Shall I connect you with our finance expert? 💰`,

    legal_enquiry: `${greeting}Important documents - I'll help! Our legal team handles:
    • Property deeds and registration
    • Contracts and agreements
    • Ownership transfer
    • All compliance requirements
    Connecting you with our legal specialist now... ⚖️`,

    complaint: `${greeting}Sorry to hear you're experiencing an issue. Our support team is here to help:
    • What's the specific problem?
    • How can we assist?
    • Any solution preferences?
    I'm escalating this to our manager immediately! 🆘`,

    general_inquiry: `${greeting}Thanks for reaching out! I'm here to assist with:
    • Property search and information
    • Schedule tours and viewings
    • Financing and legal assistance
    • General inquiries about our services
    How can I help you today? 😊`,
  };

  return responses[intent] || responses.general_inquiry;
}

// ============================================================================
// CONVERSATION STATE ANALYZER
// ============================================================================

export interface ConversationAnalysis {
  activePhase: 'discovery' | 'engagement' | 'consideration' | 'decision' | 'closing';
  nextAction: string;
  estimatedDaysToClose: number;
}

/**
 * Analyze conversation state and suggest next action
 */
export function analyzeConversationState(
  messageCount: number,
  intent: string,
  sentiment: Sentiment,
  leadScore: number
): ConversationAnalysis {
  // Determine phase based on message count and intent
  let phase: 'discovery' | 'engagement' | 'consideration' | 'decision' | 'closing';

  if (messageCount === 0) {
    phase = 'discovery';
  } else if (messageCount < 3) {
    phase = 'engagement';
  } else if (messageCount < 7) {
    phase = 'consideration';
  } else if (messageCount < 12) {
    phase = 'decision';
  } else {
    phase = 'closing';
  }

  // Suggest next action based on state
  const actions: Record<string, string> = {
    discovery: 'Send property recommendations matching their search',
    engagement: 'Schedule a property tour or video call',
    consideration: 'Provide detailed comparison with similar properties',
    decision: 'Offer financing options and prepare documentation',
    closing: 'Connect with sales manager for final negotiations',
  };

  // Estimate days to close based on lead score and phase
  const baseEstimate = {
    discovery: 14,
    engagement: 10,
    consideration: 7,
    decision: 3,
    closing: 1,
  };

  const scoreMultiplier = leadScore < 40 ? 2 : leadScore < 70 ? 1.2 : 1;
  const sentimentMultiplier = sentiment === 'negative' ? 1.5 : sentiment === 'positive' ? 0.8 : 1;

  const estimatedDays = Math.round(
    baseEstimate[phase] * scoreMultiplier * sentimentMultiplier
  );

  return {
    activePhase: phase,
    nextAction: actions[phase],
    estimatedDaysToClose: estimatedDays,
  };
}

