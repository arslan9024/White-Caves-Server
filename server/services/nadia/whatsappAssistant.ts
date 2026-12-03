/**
 * WhatsApp Assistant Service — Phase 4D
 *
 * Provides:
 *  - Intent classification with confidence scoring
 *  - Escalation decisioning
 *  - Auto-response generation
 */

import {
  detectIntent,
  detectSentiment,
  extractEntities,
  calculateLeadScore,
  generateBotResponse,
  type Sentiment,
} from './messageProcessor.js';

export interface IntentClassificationResult {
  intent: string;
  confidence: number; // 0..1
  sentiment: Sentiment;
  entities: string[];
  leadScore: number;
  firstResponseState: 'auto_reply' | 'clarify' | 'escalate_to_agent';
  shouldEscalate: boolean;
  escalationReason: string | null;
}

export interface AutoResponseResult {
  classification: IntentClassificationResult;
  response: string;
  responseType: 'bot' | 'escalate_to_agent';
}

export interface WhatsAppAssistantPolicyConfig {
  escalationConfidenceThreshold?: number;
}

const DEFAULT_ESCALATION_CONFIDENCE_THRESHOLD = 0.6;

const ESCALATION_KEYWORDS = [
  'agent',
  'human',
  'real person',
  'representative',
  'manager',
  'complaint',
  'lawyer',
  'support team',
  'speak to someone',
];

function detectEscalationRequest(message: string): boolean {
  const lower = message.toLowerCase();
  return ESCALATION_KEYWORDS.some((kw: any) => lower.includes(kw));
}

function normalizeThreshold(raw: unknown, fallback: number): number {
  if (typeof raw !== 'number' || Number.isNaN(raw)) {
    return fallback;
  }
  return Math.min(0.95, Math.max(0.2, raw));
}

/**
 * Lightweight confidence estimator for rule-based intent classification.
 */
function estimateConfidence(intent: string, entities: string[], message: string): number {
  const msgLen = message.trim().length;
  const base = intent === 'general_inquiry' ? 0.45 : 0.65;
  const entityBoost = Math.min(entities.length * 0.08, 0.24);
  const lengthBoost = msgLen >= 30 ? 0.08 : msgLen >= 15 ? 0.05 : 0.02;
  return Math.max(0.2, Math.min(0.98, base + entityBoost + lengthBoost));
}

function resolveFirstResponseState(params: {
  explicitEscalation: boolean;
  intentEscalation: boolean;
  confidence: number;
  sentiment: Sentiment;
  intent: string;
  escalationConfidenceThreshold: number;
}): 'auto_reply' | 'clarify' | 'escalate_to_agent' {
  const {
    explicitEscalation,
    intentEscalation,
    confidence,
    sentiment,
    intent,
    escalationConfidenceThreshold,
  } = params;

  const clarifyUpperBound = Math.min(0.95, escalationConfidenceThreshold + 0.12);

  if (explicitEscalation || intentEscalation || confidence < escalationConfidenceThreshold) {
    if (intent === 'general_inquiry' && !explicitEscalation && !intentEscalation) {
      return 'clarify';
    }
    return 'escalate_to_agent';
  }

  const needsClarification =
    intent === 'general_inquiry' ||
    (confidence >= escalationConfidenceThreshold && confidence < clarifyUpperBound) ||
    (sentiment === 'negative' &&
      confidence >= clarifyUpperBound &&
      confidence < Math.min(0.98, clarifyUpperBound + 0.08));

  if (needsClarification) {
    return 'clarify';
  }

  return 'auto_reply';
}

export function classifyWhatsAppIntent(
  message: string,
  policy: WhatsAppAssistantPolicyConfig = {}
): IntentClassificationResult {
  const escalationConfidenceThreshold = normalizeThreshold(
    policy.escalationConfidenceThreshold,
    DEFAULT_ESCALATION_CONFIDENCE_THRESHOLD
  );

  const intent = detectIntent(message);
  const sentiment = detectSentiment(message);
  const entities = extractEntities(message);
  const confidence = estimateConfidence(intent, entities, message);

  const leadScore = calculateLeadScore({
    messageCount: 1,
    intent,
    sentiment,
    hasPhone: true,
    entities,
  });

  const explicitEscalation = detectEscalationRequest(message);
  const confidenceEscalation = confidence < escalationConfidenceThreshold;
  const intentEscalation = intent === 'complaint' || intent === 'legal_enquiry';

  const firstResponseState = resolveFirstResponseState({
    explicitEscalation,
    intentEscalation,
    confidence,
    sentiment,
    intent,
    escalationConfidenceThreshold,
  });

  const shouldEscalate = firstResponseState === 'escalate_to_agent';

  let escalationReason: string | null = null;
  if (explicitEscalation) escalationReason = 'customer_requested_human';
  else if (intentEscalation) escalationReason = 'intent_requires_agent';
  else if (shouldEscalate && confidenceEscalation) escalationReason = 'low_intent_confidence';

  return {
    intent,
    confidence,
    sentiment,
    entities,
    leadScore,
    firstResponseState,
    shouldEscalate,
    escalationReason,
  };
}

export function generateWhatsAppAutoResponse(input: {
  message: string;
  customerName?: string;
  escalationConfidenceThreshold?: number;
}): AutoResponseResult {
  const classification = classifyWhatsAppIntent(input.message, {
    escalationConfidenceThreshold: input.escalationConfidenceThreshold,
  });

  if (classification.shouldEscalate) {
    return {
      classification,
      response:
        `Thanks for your message${input.customerName ? `, ${input.customerName}` : ''}. ` +
        `I'm connecting you to a WhatsApp specialist right now for faster assistance.`,
      responseType: 'escalate_to_agent',
    };
  }

  if (classification.firstResponseState === 'clarify') {
    return {
      classification,
      response:
        `Thanks${input.customerName ? `, ${input.customerName}` : ''}. ` +
        `To help you faster, could you share your preferred area, budget, and property type?`,
      responseType: 'bot',
    };
  }

  const response = generateBotResponse({
    intent: classification.intent,
    sentiment: classification.sentiment,
    entities: classification.entities,
    customerName: input.customerName,
  });

  return {
    classification,
    response,
    responseType: 'bot',
  };
}
