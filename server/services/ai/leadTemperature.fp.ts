/**
 * Pure Functional Lead Temperature Scoring Engine (0 LLM Tokens)
 * AEGIS V6.0: AEG-042 (<350 lines), AEG-046 (pure FP)
 */

export type LeadTemperatureTier = 'ICE_COLD' | 'COLD' | 'WARM' | 'HOT';
export type LeadMarketRole = 'LANDLORD' | 'TENANT' | 'BUYER' | 'SELLER' | 'AGENT' | 'UNKNOWN';

export interface ChatMessageSample {
  fromMe: boolean;
  body: string;
  hasMedia?: boolean;
  type?: string;
  timestamp?: number;
}

export interface TemperatureClassification {
  nextTier: LeadTemperatureTier;
  detectedRole: LeadMarketRole;
  isBroker: boolean;
  isOptOut: boolean;
  priceObjection: boolean;
  confidence: number;
  triggers: string[];
}

const TIER_RANK: Record<LeadTemperatureTier, number> = {
  ICE_COLD: 0,
  COLD: 1,
  WARM: 2,
  HOT: 3,
};

const AUTO_REPLY_RE =
  /thank you for contacting|we will get back to you|out of office|auto[- ]?reply|automated message/i;

const OPT_OUT_RE =
  /\b(stop|unsubscribe|do not contact|remove my number|not interested|wrong number)\b|لا تتصل|غير مهتم|امسح رقمي/i;

const HOT_RE =
  /\b(viewing|see the unit|visit today|visit tomorrow|send location|share location|cheque|cheques|budget confirmed|cash buyer|form [ab]|tenancy contract|call me|book a viewing)\b|معاينة|أشوف الفيلا|أشوف الشقة|شيكات|الموقع|اتصل بي/i;

const WARM_RE =
  /\b(rent|rental|buy|buying|sell|selling|bedroom|bedrooms|\d\s*br|vardon|centaury|janusia|victoria|albizia|amargo|basswood|claret|just cavalli|damac hills|budget|how much|price|available|move in|timeline)\b|إيجار|للإيجار|بيع|للبيع|غرف|كم السعر|متاح|ميزانية/i;

const BROKER_RE =
  /\b(colleague|direct client|50\/50|commission split|working on this|fellow agent|rera|broker)\b|وسيط|عميل مباشر|نصف بنصف/i;

const LANDLORD_RE = /\b(i am the owner|my property|my villa|i own|landlord)\b|أنا المالك|عندي فيلا/i;
const TENANT_RE = /\b(looking to rent|for rent|tenant|i want to rent)\b|أبحث عن إيجار|مستأجر/i;
const BUYER_RE = /\b(looking to buy|want to buy|cash buyer|mortgage buyer)\b|أبحث عن شراء|مشتري/i;
const SELLER_RE = /\b(want to sell|selling my|for sale by owner)\b|أريد البيع|للبيع/i;

const PRICE_OBJECTION_RE =
  /\b(too expensive|over budget|high price|reduce the price|discount)\b|غالي|فوق الميزانية/i;

export function maxTemperatureTier(
  a: LeadTemperatureTier,
  b: LeadTemperatureTier,
): LeadTemperatureTier {
  return TIER_RANK[a] >= TIER_RANK[b] ? a : b;
}

export function detectLeadRole(text: string): LeadMarketRole {
  if (BROKER_RE.test(text)) return 'AGENT';
  if (LANDLORD_RE.test(text)) return 'LANDLORD';
  if (SELLER_RE.test(text)) return 'SELLER';
  if (BUYER_RE.test(text)) return 'BUYER';
  if (TENANT_RE.test(text)) return 'TENANT';
  return 'UNKNOWN';
}

/**
 * Classifies a lead's temperature tier monotonically based on inbound WhatsApp messages.
 */
export function classifyLeadTemperature(
  messages: readonly ChatMessageSample[],
  currentTier: LeadTemperatureTier = 'ICE_COLD',
  tierLockedByHuman = false,
): TemperatureClassification {
  const inbound = messages.filter((m) => !m.fromMe);
  const humanInbound = inbound.filter((m) => {
    const body = (m.body ?? '').trim();
    if (!body && m.hasMedia) return true;
    return body.length > 0 && !AUTO_REPLY_RE.test(body);
  });

  const combinedText = humanInbound.map((m) => m.body ?? '').join(' \n ');
  const triggers: string[] = [];

  const isOptOut = OPT_OUT_RE.test(combinedText);
  if (isOptOut) triggers.push('OPT_OUT_SIGNAL');

  const isBroker = BROKER_RE.test(combinedText);
  if (isBroker) triggers.push('A2A_BROKER_DETECTED');

  const priceObjection = PRICE_OBJECTION_RE.test(combinedText);
  if (priceObjection) triggers.push('PRICE_OBJECTION');

  const detectedRole = detectLeadRole(combinedText);
  if (detectedRole !== 'UNKNOWN') triggers.push(`ROLE_${detectedRole}`);

  let computedTier: LeadTemperatureTier = currentTier;

  if (humanInbound.length > 0 && !isOptOut) {
    computedTier = maxTemperatureTier(computedTier, 'COLD');
    triggers.push('INBOUND_HUMAN_REPLY');

    if (WARM_RE.test(combinedText)) {
      computedTier = maxTemperatureTier(computedTier, 'WARM');
      triggers.push('WARM_INTENT_MATCH');
    }

    if (HOT_RE.test(combinedText)) {
      computedTier = maxTemperatureTier(computedTier, 'HOT');
      triggers.push('HOT_ESCALATION_MATCH');
    }

    if (humanInbound.some((m) => m.hasMedia && (m.type === 'document' || m.type === 'ptt'))) {
      computedTier = maxTemperatureTier(computedTier, 'WARM');
      triggers.push('HIGH_INTENT_MEDIA');
    }
  }

  const nextTier = tierLockedByHuman ? currentTier : maxTemperatureTier(currentTier, computedTier);
  const confidence =
    nextTier === 'HOT' ? 0.92 : nextTier === 'WARM' ? 0.8 : nextTier === 'COLD' ? 0.7 : 0.5;

  return {
    nextTier,
    detectedRole,
    isBroker,
    isOptOut,
    priceObjection,
    confidence,
    triggers,
  };
}
