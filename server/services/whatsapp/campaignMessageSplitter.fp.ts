/**
 * Pure Campaign Message Splitter (AEG-042, AEG-046, AEG-043-P)
 *
 * Splits any DH2 WhatsApp campaign outreach payload into 3 separate,
 * naturally paced OutboundBubble items:
 *   1. GREETING
 *   2. ICE_BREAKER
 *   3. PROPERTY_INQUIRY
 *
 * Never concatenates bubbles into a single string.
 * Strips accidental house/villa/plot numbers and agency branding (AEG-043-P).
 */

export type OutboundBubbleKind = 'GREETING' | 'ICE_BREAKER' | 'PROPERTY_INQUIRY';

export interface OutboundBubble {
  readonly step: 1 | 2 | 3;
  readonly kind: OutboundBubbleKind;
  readonly text: string;
  readonly typingDurationMs: number;
  readonly delayBeforeSendMs: number;
}

export interface CampaignOutreachPayload {
  readonly greeting?: string;
  readonly iceBreaker?: string;
  readonly propertyInquiry?: string;
  readonly community?: string;
  readonly cluster?: string;
  readonly leadName?: string;
  readonly seed?: number;
}

const MIN_TYPING_MS = 2500;
const MAX_TYPING_MS = 8500;
const INTRA_LEAD_MIN_DELAY_MS = 3000;
const INTRA_LEAD_MAX_DELAY_MS = 9500;

const HOUSE_PLOT_PATTERNS: readonly RegExp[] = [
  /\b(?:villa|house|plot|unit|apt|apartment|flat|building|bldg|tower)\s*(?:no\.?|number|#|:)?\s*[a-z0-9-]{1,10}\b/gi,
  /(?:^|\s)#\d{1,6}[a-z]?\b/gi,
];

const AGENCY_BRANDING_PATTERNS: readonly RegExp[] = [
  /\bwhite\s*caves(?:\s+real\s+estate(?:\s+llc)?)?\b/gi,
  /\breal\s+estate\s+(?:llc|brokerage|agency)\b/gi,
  /\bproperties\s+llc\b/gi,
];

/**
 * Deterministic bounded pseudo-random helper in [0, 1) from an integer seed.
 */
export function deterministicUnitJitter(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * Strips accidental house/villa/plot numbers and company/agency branding
 * per AEG-043-P while preserving community/cluster names (e.g. DAMAC Hills 2).
 */
export function sanitizeOutreachText(raw: string): string {
  let cleaned = raw;
  for (const pattern of HOUSE_PLOT_PATTERNS) {
    cleaned = cleaned.replace(pattern, '');
  }
  for (const pattern of AGENCY_BRANDING_PATTERNS) {
    cleaned = cleaned.replace(pattern, '');
  }
  return cleaned
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+([,?.!])/g, '$1')
    .trim();
}

/**
 * Computes human-like typing duration in [2500ms, 8500ms] scaled by text length
 * plus deterministic bounded jitter.
 */
export function computeTypingDurationMs(text: string, seed = 1): number {
  const baseMs = MIN_TYPING_MS + Math.min(4800, text.length * 45);
  const jitterRange = 1200;
  const jitter = Math.round(deterministicUnitJitter(seed + text.length) * jitterRange);
  return Math.max(MIN_TYPING_MS, Math.min(MAX_TYPING_MS, baseMs + jitter));
}

/**
 * Computes intra-lead delay before sending Bubble 2 or Bubble 3 in [3000ms, 9500ms].
 */
export function computeIntraLeadDelayMs(typingDurationMs: number, seed = 1): number {
  const extraPauseMs = 500 + Math.round(deterministicUnitJitter(seed * 7) * 500);
  return Math.max(
    INTRA_LEAD_MIN_DELAY_MS,
    Math.min(INTRA_LEAD_MAX_DELAY_MS, typingDurationMs + extraPauseMs)
  );
}

function buildDefaultGreeting(leadName?: string): string {
  const name = leadName ? ` ${leadName.trim()}` : '';
  return `Hi${name}, hope you're having a great day!`;
}

function buildDefaultIceBreaker(community?: string, cluster?: string): string {
  const area = cluster ? `${cluster} in ${community ?? 'DAMAC Hills 2'}` : (community ?? 'DAMAC Hills 2');
  return `I'm reaching out regarding properties in ${area}.`;
}

function buildDefaultPropertyInquiry(community?: string): string {
  const area = community ?? 'DAMAC Hills 2';
  return `Are you currently considering any options or availability in ${area}?`;
}

/**
 * Splits a campaign outreach payload into 3 distinct, ordered OutboundBubble items.
 */
export function splitCampaignOutreach(payload: CampaignOutreachPayload): readonly OutboundBubble[] {
  const baseSeed = payload.seed ?? 42;
  const community = payload.community ?? 'DAMAC Hills 2';

  const rawGreeting = payload.greeting?.trim() || buildDefaultGreeting(payload.leadName);
  const rawIceBreaker =
    payload.iceBreaker?.trim() || buildDefaultIceBreaker(community, payload.cluster);
  const rawInquiry =
    payload.propertyInquiry?.trim() || buildDefaultPropertyInquiry(community);

  const greetingText = sanitizeOutreachText(rawGreeting);
  const iceBreakerText = sanitizeOutreachText(rawIceBreaker);
  const inquiryText = sanitizeOutreachText(rawInquiry);

  const typing1 = computeTypingDurationMs(greetingText, baseSeed + 1);
  const typing2 = computeTypingDurationMs(iceBreakerText, baseSeed + 2);
  const typing3 = computeTypingDurationMs(inquiryText, baseSeed + 3);

  return [
    {
      step: 1,
      kind: 'GREETING',
      text: greetingText,
      typingDurationMs: typing1,
      delayBeforeSendMs: 0,
    },
    {
      step: 2,
      kind: 'ICE_BREAKER',
      text: iceBreakerText,
      typingDurationMs: typing2,
      delayBeforeSendMs: computeIntraLeadDelayMs(typing2, baseSeed + 20),
    },
    {
      step: 3,
      kind: 'PROPERTY_INQUIRY',
      text: inquiryText,
      typingDurationMs: typing3,
      delayBeforeSendMs: computeIntraLeadDelayMs(typing3, baseSeed + 30),
    },
  ];
}
