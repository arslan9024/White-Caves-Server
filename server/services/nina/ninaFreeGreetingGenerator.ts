// server/services/nina/ninaFreeGreetingGenerator.ts
import {
  GROQ_CHAT_COMPLETIONS_URL,
  NINA_GREETING_FETCH_TIMEOUT_MS,
  OPENROUTER_CHAT_COMPLETIONS_URL,
} from './ninaFreeGreetingGenerator.constants.js';
import {
  classifyLeadNameCulture,
  classifyLeadPhone,
  type LeadNameCulture,
  type LeadPhoneRegion,
} from '../whatsapp/akoyaLeadHygiene.fp.js';

export const FALLBACK_GREETING_TEMPLATES: readonly string[] = [
  "Hello, hope you're having a great day!",
  "Salam, hope you're doing well today!",
  'Hi there, hope your week is going smoothly!',
  "Hello! Hope you're having a wonderful day.",
  "Salam! Wishing you a great day ahead.",
] as const;

const FORBIDDEN_GREETING_TERMS = /\b(commission|linda|arslan|white caves|rent|sale|buy|sell|price)\b/i;
const FORBIDDEN_PART9_TERMS = /\b(commission|linda|arslan|white caves|price|budget|aed)\b/i;
const FORBIDDEN_PART10_TERMS = /\b(commission|linda|arslan|white caves)\b/i;

export const FALLBACK_PART9_TEMPLATES: readonly string[] = [
  'May I ask if your property is available for rent or sale?',
  'Is your property currently available for rent or for sale?',
  'Quick question — is your unit available for rent or sale?',
] as const;

export const FALLBACK_PART10_TEMPLATES = {
  LANDLORD_SELLER: [
    'Thank you! Could you confirm your asking price for the property?',
    'Thanks! What is your asking price for the unit?',
  ],
  TENANT_BUYER: [
    'Thank you! Could you confirm your budget range for the property?',
    'Thanks! What budget range are you considering for the property?',
  ],
} as const;

function sanitizeLines(lines: string[], forbiddenRe: RegExp, minLen = 10, maxLen = 110): string[] {
  return lines
    .map(l => l.replace(/^\d+[.)]\s*/, '').replace(/^["'-]\s*|["']$/g, '').trim())
    .filter(l => l.length >= minLen && l.length <= maxLen && !forbiddenRe.test(l));
}

async function callFreeLlmVariations(
  systemPrompt: string,
  userPrompt: string,
  forbiddenRe: RegExp,
  fallback: readonly string[],
  count = 5,
  maxLen = 110
): Promise<string[]> {
  const groqKey = process.env.GROQ_API_KEY?.trim();
  const openRouterKey = process.env.OPENROUTER_API_KEY?.trim();

  const endpoint = groqKey
    ? GROQ_CHAT_COMPLETIONS_URL
    : openRouterKey
      ? OPENROUTER_CHAT_COMPLETIONS_URL
      : null;

  const apiKey = groqKey || openRouterKey;
  if (!endpoint || !apiKey) {
    return [...fallback];
  }

  const model = groqKey ? 'llama-3.1-8b-instant' : 'meta-llama/llama-3.1-8b-instruct:free';

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), NINA_GREETING_FETCH_TIMEOUT_MS);
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.7,
        max_tokens: 220,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!res.ok) return [...fallback];
    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const raw = json.choices?.[0]?.message?.content || '';
    const cleaned = sanitizeLines(raw.split(/\r?\n/), forbiddenRe, 10, maxLen);
    return cleaned.length > 0 ? cleaned.slice(0, count) : [...fallback];
  } catch {
    return [...fallback];
  }
}

export interface NinaGreetingContext {
  nameCulture: LeadNameCulture;
  phoneRegion: LeadPhoneRegion;
  isUaePhone: boolean;
  greeting: string;
}

export function buildNinaGreetingContext(input: {
  name?: string;
  phoneE164?: string | null;
}): NinaGreetingContext {
  const nameCulture = classifyLeadNameCulture(input.name);
  const phoneMeta = classifyLeadPhone(input.phoneE164 ?? null);
  const preferSalam =
    nameCulture === 'ARABIC_MUSLIM' ||
    nameCulture === 'SOUTH_ASIAN_MUSLIM' ||
    (nameCulture === 'UNKNOWN' && (phoneMeta.isUae || phoneMeta.region === 'GCC'));

  const greeting = preferSalam
    ? "Salam, hope you're doing well today!"
    : "Hello, hope you're having a great day!";

  return {
    nameCulture,
    phoneRegion: phoneMeta.region,
    isUaePhone: phoneMeta.isUae,
    greeting,
  };
}

export async function generateFreeLlmGreetings(count = 5): Promise<string[]> {
  return callFreeLlmVariations(
    'Generate short, warm WhatsApp greetings only. No names, no company names, no real estate, rent, sale, or commission mentions. Under 12 words each. One per line.',
    `Generate ${count} natural English/Salam greeting variations.`,
    FORBIDDEN_GREETING_TERMS,
    FALLBACK_GREETING_TEMPLATES,
    count,
    90
  );
}

export async function generateFreeLlmPart9Availability(count = 5): Promise<string[]> {
  return callFreeLlmVariations(
    'Generate polite, concise WhatsApp questions asking if a property is available for rent or sale. No names, no company names, no price/budget/commission mentions. Under 16 words each. One per line.',
    `Generate ${count} natural variations asking if the property is available for rent or sale.`,
    FORBIDDEN_PART9_TERMS,
    FALLBACK_PART9_TEMPLATES,
    count
  );
}

export async function generateFreeLlmPart10PriceBudget(
  role: 'LANDLORD_SELLER' | 'TENANT_BUYER',
  count = 5
): Promise<string[]> {
  const target = role === 'LANDLORD_SELLER' ? 'asking price' : 'budget range';
  return callFreeLlmVariations(
    `Generate polite, concise WhatsApp questions asking for the ${target} of a property. No names, no company names, no commission mentions. Under 16 words each. One per line.`,
    `Generate ${count} natural variations asking for the ${target}.`,
    FORBIDDEN_PART10_TERMS,
    FALLBACK_PART10_TEMPLATES[role],
    count
  );
}
