export type BudgetPeriod = 'annual' | 'monthly' | 'sale' | 'unknown';

export interface BudgetPreference {
  readonly amountAed: number;
  readonly raw: string;
  readonly period: BudgetPeriod;
}

export type MoveInUrgency = 'immediate' | 'short_term' | 'scheduled' | 'flexible';

export interface MoveInPreference {
  readonly raw: string;
  readonly normalized: string;
  readonly urgency: MoveInUrgency;
}

export interface ExtractedPreferences {
  readonly cluster: string | null;
  readonly budget: BudgetPreference | null;
  readonly bedrooms: number | null;
  readonly moveIn: MoveInPreference | null;
  readonly hasAnyPreference: boolean;
  readonly confidence: number;
}

const KNOWN_CLUSTERS: readonly string[] = [
  'Pacifica',
  'Claret',
  'Juniper',
  'Coursetia',
  'Amargo',
  'Albizia',
  'Odora',
  'Zinnia',
  'Vardon',
  'Avencia',
  'Basswood',
  'Sycamore',
  'Janusia',
  'Primrose',
  'Aster',
  'Aknan',
  'Mulberry',
  'Trixis',
  'Virdis',
  'Navitas',
  'Victoria',
  'Mimosa',
  'Aquilegia',
  'Amazonia',
  'Sanctuary',
  'Just Cavalli',
  'DAMAC Hills 2',
  'DAMAC Hills',
  'Akoya Oxygen',
  'Akoya',
];

const WORD_NUMBERS: Readonly<Record<string, number>> = {
  studio: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
};

export function extractCluster(text: string): string | null {
  if (!text || !text.trim()) return null;

  for (const cluster of KNOWN_CLUSTERS) {
    const escaped = cluster.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`\\b${escaped}\\b`, 'i');
    if (regex.test(text)) {
      return cluster;
    }
  }

  const explicitClusterMatch = text.match(
    /\b(?:cluster|community|area)\s*(?::|-|is)?\s*([A-Z][a-zA-Z0-9-]+(?:\s+[A-Z][a-zA-Z0-9-]+)?)/i,
  );
  if (explicitClusterMatch?.[1]) {
    const candidate = explicitClusterMatch[1].trim();
    if (candidate.length >= 3) {
      return candidate;
    }
  }

  return null;
}

function inferBudgetPeriod(text: string, amountAed: number): BudgetPeriod {
  if (/\b(?:per\s*month|\/mo|monthly|a\s*month|pm)\b/i.test(text)) {
    return 'monthly';
  }
  if (/\b(?:per\s*year|\/yr|yearly|annual|annually|a\s*year|pa)\b/i.test(text)) {
    return 'annual';
  }
  if (/\b(?:buy|purchase|sale|selling\s*price)\b/i.test(text) || amountAed >= 400_000) {
    return 'sale';
  }
  if (amountAed >= 20_000) {
    return 'annual';
  }
  return 'unknown';
}

export function extractBudget(text: string): BudgetPreference | null {
  if (!text || !text.trim()) return null;

  const patterns: readonly RegExp[] = [
    /(?:aed|dhs?)?\s*(\d+(?:\.\d+)?)\s*(m|mn|million)\b/i,
    /(?:aed|dhs?)?\s*(\d+(?:\.\d+)?)\s*(k)\b/i,
    /(?:aed|dhs?)\s*(\d{1,3}(?:,\d{3})+|\d{4,8})\b/i,
    /\b(\d{1,3}(?:,\d{3})+|\d{5,8})\s*(?:aed|dhs?)\b/i,
    /\bbudget\s*(?:is|of|:|-|around|max|up\s*to)?\s*(\d{1,3}(?:,\d{3})+|\d{4,8})\b/i,
  ];

  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (!match) continue;

    const raw = match[0].trim();
    const numericPart = Number(match[1].replace(/,/g, ''));
    if (!Number.isFinite(numericPart) || numericPart <= 0) continue;

    const unit = (match[2] ?? '').toLowerCase();
    let multiplier = 1;
    if (unit === 'k') multiplier = 1_000;
    if (unit === 'm' || unit === 'mn' || unit === 'million') multiplier = 1_000_000;

    const amountAed = Math.round(numericPart * multiplier);
    if (amountAed < 1_000) continue;

    return {
      amountAed,
      raw,
      period: inferBudgetPeriod(text, amountAed),
    };
  }

  return null;
}

export function extractBedrooms(text: string): number | null {
  if (!text || !text.trim()) return null;

  if (/\bstudio\b/i.test(text)) {
    return 0;
  }

  const digitMatch = text.match(
    /\b(\d{1,2})\s*(?:-\s*)?(?:br|b\/r|bed(?:room)?s?|bhk)\b/i,
  );
  if (digitMatch?.[1]) {
    const count = Number(digitMatch[1]);
    if (Number.isInteger(count) && count >= 1 && count <= 12) {
      return count;
    }
  }

  const wordMatch = text.match(
    /\b(one|two|three|four|five|six|seven)\s*(?:-\s*)?(?:bed(?:room)?s?|br)\b/i,
  );
  if (wordMatch?.[1]) {
    return WORD_NUMBERS[wordMatch[1].toLowerCase()] ?? null;
  }

  return null;
}

export function extractMoveIn(text: string): MoveInPreference | null {
  if (!text || !text.trim()) return null;

  const immediateMatch = text.match(
    /\b(immediately|immediate|asap|right\s+now|ready\s+now|this\s+week)\b/i,
  );
  if (immediateMatch?.[0]) {
    return {
      raw: immediateMatch[0].trim(),
      normalized: 'immediate',
      urgency: 'immediate',
    };
  }

  const shortTermMatch = text.match(
    /\b(next\s+month|this\s+month|end\s+of\s+(?:the\s+)?month|in\s+\d+\s+(?:days?|weeks?|months?)|next\s+week)\b/i,
  );
  if (shortTermMatch?.[0]) {
    return {
      raw: shortTermMatch[0].trim(),
      normalized: shortTermMatch[0].trim().toLowerCase(),
      urgency: 'short_term',
    };
  }

  const monthMatch = text.match(
    /\b(?:move\s*in|moving|from|in|by)?\s*((?:\d{1,2}(?:st|nd|rd|th)?\s+)?(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?:\s+\d{4})?)\b/i,
  );
  if (monthMatch?.[1]) {
    return {
      raw: monthMatch[1].trim(),
      normalized: monthMatch[1].trim().toLowerCase(),
      urgency: 'scheduled',
    };
  }

  const flexibleMatch = text.match(/\b(flexible|any\s*time|no\s+rush)\b/i);
  if (flexibleMatch?.[0]) {
    return {
      raw: flexibleMatch[0].trim(),
      normalized: 'flexible',
      urgency: 'flexible',
    };
  }

  return null;
}

export function extractPreferences(text: string): ExtractedPreferences {
  const cluster = extractCluster(text);
  const budget = extractBudget(text);
  const bedrooms = extractBedrooms(text);
  const moveIn = extractMoveIn(text);

  const extractedCount = [cluster, budget, bedrooms, moveIn].filter(
    (value: any) => value !== null,
  ).length;

  return {
    cluster,
    budget,
    bedrooms,
    moveIn,
    hasAnyPreference: extractedCount > 0,
    confidence: Number((extractedCount / 4).toFixed(2)),
  };
}
