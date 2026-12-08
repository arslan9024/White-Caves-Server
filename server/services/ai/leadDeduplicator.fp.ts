/**
 * leadDeduplicator.fp.ts — Pure FP module (AEG-046)
 *
 * Code-Switching Intent Extractor & E.164 Lead Deduplicator.
 * Normalizes English + Arabic + Romanized Urdu/Hindi WhatsApp queries,
 * extracts cluster, layout, beds, cheques, and AED budget,
 * and merges repeat inquiries by normalized +971... E.164 phone.
 *
 * AEG-043-P: Preserves original source attribution.
 */

export type ParsedLeadIntent = {
  community?: string;
  bedrooms?: number;
  cheques?: number;
  budgetAed?: number;
  rawQuery: string;
  language: 'EN' | 'AR' | 'UR' | 'MIXED';
};

export type LeadRecord = {
  normalizedPhone: string;
  originalPhone: string;
  source: 'WHATSAPP' | 'WEB' | 'PORTAL';
  intent: ParsedLeadIntent;
  seenAt: string;
};

export type DeduplicatedLead = {
  normalizedPhone: string;
  firstSeen: string;
  lastSeen: string;
  sources: Array<'WHATSAPP' | 'WEB' | 'PORTAL'>;
  mergedIntents: ParsedLeadIntent[];
  primaryIntent: ParsedLeadIntent;
};

/** Normalize a phone number to E.164 +971... format */
export function normalizeUaePhone(raw: string): string | null {
  const digits = raw.replace(/\D/g, '');
  if (digits.startsWith('971') && digits.length === 12)
    return `+${digits}`;
  if (digits.startsWith('0') && digits.length === 10)
    return `+971${digits.slice(1)}`;
  if (digits.length === 9 && !digits.startsWith('0'))
    return `+971${digits}`;
  return null;
}

const COMMUNITY_ALIASES: Record<string, string> = {
  'damac hills 2': 'DAMAC_HILLS_2',
  'damac hills2': 'DAMAC_HILLS_2',
  'akoya oxygen': 'DAMAC_HILLS_2',
  akoya: 'DAMAC_HILLS_2',
  'اكويا': 'DAMAC_HILLS_2',
  'داماك هيلز': 'DAMAC_HILLS_2',
  'the valley': 'THE_VALLEY',
  'the valley by emaar': 'THE_VALLEY',
  'ذا فالي': 'THE_VALLEY',
  jvc: 'JVC',
  'jumeirah village circle': 'JVC',
  'business bay': 'BUSINESS_BAY',
  'downtown dubai': 'DOWNTOWN_DUBAI',
};

const BED_PATTERNS: [RegExp, number][] = [
  [/\b(studio)\b/i, 0],
  [/\b1\s*b(ed|r|hk)?\b/i, 1],
  [/\b2\s*b(ed|r|hk)?\b/i, 2],
  [/\b3\s*b(ed|r|hk)?\b/i, 3],
  [/\b4\s*b(ed|r|hk)?\b/i, 4],
  [/\b5\s*b(ed|r|hk)?\b/i, 5],
  [/غرف[ة]?\s*([1-5])/i, -1], // Arabic — capture group
];

const CHEQUE_PATTERN = /(\d+)\s*(cheque|cheques|chq|شيك)/i;
const BUDGET_PATTERN = /(\d[\d,]*)\s*(k|thousand|aed)/i;

/**
 * Detect language hint from query characters.
 */
function detectLanguage(query: string): ParsedLeadIntent['language'] {
  const hasArabic = /[\u0600-\u06FF]/.test(query);
  const hasLatin = /[a-zA-Z]/.test(query);
  if (hasArabic && hasLatin) return 'MIXED';
  if (hasArabic) return 'AR';
  return 'EN';
}

/**
 * Extract intent signals from a WhatsApp query.
 */
export function extractIntent(rawQuery: string): ParsedLeadIntent {
  const lower = rawQuery.toLowerCase();
  const language = detectLanguage(rawQuery);

  let community: string | undefined;
  for (const [alias, normalized] of Object.entries(COMMUNITY_ALIASES)) {
    if (lower.includes(alias)) {
      community = normalized;
      break;
    }
  }

  let bedrooms: number | undefined;
  for (const [pattern, beds] of BED_PATTERNS) {
    const match = rawQuery.match(pattern);
    if (match) {
      bedrooms = beds === -1 ? parseInt(match[1] ?? '1', 10) : beds;
      break;
    }
  }

  let cheques: number | undefined;
  const chequeMatch = rawQuery.match(CHEQUE_PATTERN);
  if (chequeMatch) cheques = parseInt(chequeMatch[1], 10);

  let budgetAed: number | undefined;
  const budgetMatch = rawQuery.match(BUDGET_PATTERN);
  if (budgetMatch) {
    const raw = parseInt(budgetMatch[1].replace(/,/g, ''), 10);
    const multiplier = /k|thousand/i.test(budgetMatch[2] ?? '') ? 1000 : 1;
    budgetAed = raw * multiplier;
  }

  return { community, bedrooms, cheques, budgetAed, rawQuery, language };
}

/**
 * Deduplicate a batch of lead records by normalized E.164 phone number.
 * Preserves original source attribution on each merged record.
 */
export function deduplicateLeads(
  records: LeadRecord[],
): DeduplicatedLead[] {
  const map = new Map<string, DeduplicatedLead>();

  for (const record of records) {
    const existing = map.get(record.normalizedPhone);
    if (!existing) {
      map.set(record.normalizedPhone, {
        normalizedPhone: record.normalizedPhone,
        firstSeen: record.seenAt,
        lastSeen: record.seenAt,
        sources: [record.source],
        mergedIntents: [record.intent],
        primaryIntent: record.intent,
      });
    } else {
      if (record.seenAt < existing.firstSeen)
        existing.firstSeen = record.seenAt;
      if (record.seenAt > existing.lastSeen)
        existing.lastSeen = record.seenAt;
      if (!existing.sources.includes(record.source))
        existing.sources.push(record.source);
      existing.mergedIntents.push(record.intent);
      // Most recent intent becomes primary
      existing.primaryIntent = record.intent;
    }
  }

  return [...map.values()];
}

export type CampaignAttribution = {
  campaignManagerId: 'dina-colson' | 'yamina-belkasem';
  campaignManagerName: 'Dina Colson' | 'Yamina Belkasem';
  community: 'the-valley' | 'damac-hills-2';
};

/**
 * Resolve AI Campaign Manager attribution from UTM/campaign tags or community slug.
 * Returns null when no dedicated campaign manager matches (caller falls back to default).
 */
export function resolveCampaignManager(input: {
  campaignManager?: string;
  community?: string;
  tags?: string[];
}): CampaignAttribution | null {
  const tokens = [
    input.campaignManager ?? '',
    input.community ?? '',
    ...(input.tags ?? []),
  ]
    .join(' ')
    .toLowerCase();

  if (
    tokens.includes('dina-colson') ||
    tokens.includes('the-valley') ||
    tokens.includes('the valley')
  ) {
    return {
      campaignManagerId: 'dina-colson',
      campaignManagerName: 'Dina Colson',
      community: 'the-valley',
    };
  }

  if (
    tokens.includes('yamina-belkasem') ||
    tokens.includes('damac-hills-2') ||
    tokens.includes('damac hills 2') ||
    tokens.includes('akoya')
  ) {
    return {
      campaignManagerId: 'yamina-belkasem',
      campaignManagerName: 'Yamina Belkasem',
      community: 'damac-hills-2',
    };
  }

  return null;
}
