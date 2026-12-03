/**
 * Tier-0 Zero-Cost Deterministic Pre-Router (AEG-046)
 * Answers common DH2 leasing FAQ intents in sub-millisecond time before paid LLM calls.
 */

export type FastPathIntent =
  | 'AVAILABILITY_FAQ'
  | 'CHEQUES_FAQ'
  | 'LOCATION_FAQ'
  | 'VIEWING_SLOTS_FAQ'
  | 'FALLTHROUGH';

export interface SanctumFastPathInput {
  readonly message: string;
  readonly community?: string;
  readonly customerName?: string;
  readonly availableCount?: number;
}

export interface SanctumFastPathResult {
  readonly handled: boolean;
  readonly reply: string | null;
  readonly intent: FastPathIntent;
  readonly zeroCostTier: 0 | null;
  readonly matchedKeywords: string[];
}

export function evaluateSanctumFastPath(input: SanctumFastPathInput): SanctumFastPathResult {
  const text = (input.message || '').trim().toLowerCase();
  const community = input.community || 'DAMAC Hills 2';
  const greeting = input.customerName ? `Hi ${input.customerName}, ` : '';

  if (/\b(available|availability|vacant|still free|units left)\b/.test(text)) {
    const countInfo = input.availableCount !== undefined ? ` (${input.availableCount} verified unit(s) currently open)` : '';
    return {
      handled: true,
      reply: `${greeting}yes, we have verified units available in ${community}${countInfo}. Would you like me to share options or book a viewing?`,
      intent: 'AVAILABILITY_FAQ',
      zeroCostTier: 0,
      matchedKeywords: ['available'],
    };
  }

  if (/\b(cheque|cheques|installment|payment plan)\b/.test(text)) {
    return {
      handled: true,
      reply: `${greeting}most ${community} landlords accept 1 to 4 cheques (some 6 cheques depending on the unit). How many cheques do you prefer?`,
      intent: 'CHEQUES_FAQ',
      zeroCostTier: 0,
      matchedKeywords: ['cheques'],
    };
  }

  if (/\b(location|where|map|directions|cluster)\b/.test(text)) {
    return {
      handled: true,
      reply: `${greeting}our featured units are in ${community}, Dubai (accessible via Al Qudra Road / Jebel Ali Lehbab Road). I can send the exact cluster pin once your viewing is confirmed.`,
      intent: 'LOCATION_FAQ',
      zeroCostTier: 0,
      matchedKeywords: ['location'],
    };
  }

  if (/\b(viewing|visit|tour|appointment|slot|when can i see)\b/.test(text)) {
    return {
      handled: true,
      reply: `${greeting}we conduct ${community} viewings daily between 08:30 and 21:30 GST (excluding Friday 12:00-14:30) with 45-minute buffers. What day and time works best for you?`,
      intent: 'VIEWING_SLOTS_FAQ',
      zeroCostTier: 0,
      matchedKeywords: ['viewing'],
    };
  }

  return {
    handled: false,
    reply: null,
    intent: 'FALLTHROUGH',
    zeroCostTier: null,
    matchedKeywords: [],
  };
}
