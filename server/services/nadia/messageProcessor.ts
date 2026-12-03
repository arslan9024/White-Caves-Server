/**
 * NADIA Message Processor - Mock NLP Services
 * Handles intent detection, lead scoring, sentiment analysis, entity extraction
 * In production, these would be replaced with real NLP engines (Nina for NLP, Meta APIs for sentiment)
 */

// ============================================================================
// INTENT DETECTION
// ============================================================================

export interface IntentResult {
  intent: string;
  confidence: number;
}

// Mock intent keywords (in production, would use real NLP)
const INTENT_KEYWORDS: Record<string, string[]> = {
  property_search: [
    'property',
    'apartment',
    'villa',
    'land',
    'house',
    'home',
    'apartment',
    'penthouse',
    'commercial',
    'search',
    'looking',
    'find',
  ],
  schedule_tour: [
    'tour',
    'visit',
    'see',
    'view',
    'schedule',
    'appointment',
    'time',
    'when',
    'available',
    'book',
  ],
  information_request: [
    'price',
    'cost',
    'bedrooms',
    'beds',
    'baths',
    'specifications',
    'specs',
    'details',
    'amenities',
    'facilities',
    'area',
    'size',
  ],
  make_offer: [
    'offer',
    'negotiate',
    'buy',
    'purchase',
    'price',
    'interested',
    'proceed',
    'next step',
    'payment',
  ],
  financing: [
    'loan',
    'mortgage',
    'finance',
    'payment plan',
    'emi',
    'installment',
    'funding',
    'credit',
  ],
  legal_enquiry: ['contract', 'deed', 'registration', 'legal', 'authorization', 'documents', 'paperwork'],
  complaint: ['issue', 'problem', 'help', 'urgent', 'error', 'broken', 'not working', 'complaint'],
};

/**
 * Detect intent from customer message
 * Returns intent and confidence score
 */
export function detectIntent(messageContent: string): string {
  const lower = messageContent.toLowerCase();
  let bestMatch = 'general_inquiry';
  let highestKeywordCount = 0;

  // Score each intent based on keyword matches
  for (const [intent, keywords] of Object.entries(INTENT_KEYWORDS)) {
    const matchCount = keywords.filter((kw: any) => lower.includes(kw)).length;
    if (matchCount > highestKeywordCount) {
      highestKeywordCount = matchCount;
      bestMatch = intent;
    }
  }

  return highestKeywordCount > 0 ? bestMatch : 'general_inquiry';
}

// ============================================================================
// SENTIMENT ANALYSIS
// ============================================================================

const POSITIVE_KEYWORDS = [
  'good',
  'great',
  'love',
  'amazing',
  'perfect',
  'excellent',
  'wonderful',
  'fantastic',
  'interested',
  'excited',
  'happy',
];
const NEGATIVE_KEYWORDS = [
  'bad',
  'hate',
  'terrible',
  'awful',
  'ugly',
  'disappointing',
  'poor',
  'worst',
  'angry',
  'frustrated',
];
const NEUTRAL_KEYWORDS = ['ok', 'fine', 'alright', 'maybe', 'perhaps', 'could', 'might'];

export type Sentiment = 'positive' | 'neutral' | 'negative';

/**
 * Detect sentiment from message
 * Returns sentiment classification
 */
export function detectSentiment(messageContent: string): Sentiment {
  const lower = messageContent.toLowerCase();

  const positiveCount = POSITIVE_KEYWORDS.filter((w: any) => lower.includes(w)).length;
  const negativeCount = NEGATIVE_KEYWORDS.filter((w: any) => lower.includes(w)).length;
  const neutralCount = NEUTRAL_KEYWORDS.filter((w: any) => lower.includes(w)).length;

  // If no matches, return neutral
  if (positiveCount === 0 && negativeCount === 0 && neutralCount === 0) {
    return 'neutral';
  }

  if (positiveCount > negativeCount && positiveCount > neutralCount) {
    return 'positive';
  }
  if (negativeCount > positiveCount && negativeCount > neutralCount) {
    return 'negative';
  }
  return 'neutral';
}

// ============================================================================
// ENTITY EXTRACTION
// ============================================================================

export interface ExtractedEntities {
  propertyType?: string;
  bedrooms?: number;
  priceRange?: string;
  location?: string;
  amenities?: string[];
}

const PROPERTY_TYPES = ['villa', 'apartment', 'studio', 'penthouse', 'townhouse', 'land', 'commercial'];
const LOCATIONS = [
  'dubai marina',
  'downtown dubai',
  'palm jumeirah',
  'jbr',
  'deira',
  'bur dubai',
  'ajman',
  'dubai hills',
  'emirates hills',
];
const AMENITIES = [
  'pool',
  'gym',
  'parking',
  'garden',
  'balcony',
  'maid room',
  'laundry',
  'ac',
  'furnished',
];

/**
 * Extract key entities from message
 * Returns array of identified entities
 */
export function extractEntities(messageContent: string): string[] {
  const lower = messageContent.toLowerCase();
  const entities: string[] = [];

  // Check property types
  for (const type of PROPERTY_TYPES) {
    if (lower.includes(type)) {
      entities.push(`property_type:${type}`);
      break; // Only take first matching type
    }
  }

  // Check locations
  for (const location of LOCATIONS) {
    if (lower.includes(location)) {
      entities.push(`location:${location}`);
      break; // Only take first matching location
    }
  }

  // Check for bedroom mentions (e.g., "2 bed", "3br")
  const bedroomMatch = lower.match(/(\d+)\s*(?:bed|br|bedroom)/i);
  if (bedroomMatch) {
    entities.push(`bedrooms:${bedroomMatch[1]}`);
  }

  // Check for price mentions
  if (lower.match(/\d+\s*(?:million|lakh|thousand|k)/) || lower.match(/aed\s*\d+/i)) {
    entities.push('price_mentioned');
  }

  // Check amenities
  for (const amenity of AMENITIES) {
    if (lower.includes(amenity)) {
      entities.push(`amenity:${amenity}`);
    }
  }

  return entities;
}

export {
  type ScoringFactor,
  calculateLeadScore,
  type BotResponseContext,
  generateBotResponse,
  type ConversationAnalysis,
  analyzeConversationState,
} from './messageScoringAndResponse.js';
