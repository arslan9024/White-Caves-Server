// server/services/nina/ninaFreeGreetingGenerator.ts

export const FALLBACK_GREETING_TEMPLATES: readonly string[] = [
  "Hello, hope you're having a great day!",
  "Salam, hope you're doing well today!",
  'Hi there, hope your week is going smoothly!',
  "Hello! Hope you're having a wonderful day.",
  "Salam! Wishing you a great day ahead.",
] as const;

const FORBIDDEN_GREETING_TERMS = /\b(commission|linda|arslan|white caves|rent|sale|buy|sell|price)\b/i;

function sanitizeGreetings(lines: string[]): string[] {
  return lines
    .map(l => l.replace(/^\d+[.)]\s*/, '').replace(/^["'-]\s*|["']$/g, '').trim())
    .filter(l => l.length >= 10 && l.length <= 90 && !FORBIDDEN_GREETING_TERMS.test(l));
}

export async function generateFreeLlmGreetings(count = 5): Promise<string[]> {
  const groqKey = process.env.GROQ_API_KEY?.trim();
  const openRouterKey = process.env.OPENROUTER_API_KEY?.trim();

  const endpoint = groqKey
    ? 'https://api.groq.com/openai/v1/chat/completions'
    : openRouterKey
      ? 'https://openrouter.ai/api/v1/chat/completions'
      : null;

  const apiKey = groqKey || openRouterKey;
  if (!endpoint || !apiKey) {
    return [...FALLBACK_GREETING_TEMPLATES];
  }

  const model = groqKey ? 'llama-3.1-8b-instant' : 'meta-llama/llama-3.1-8b-instruct:free';

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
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
          {
            role: 'system',
            content:
              'Generate short, warm WhatsApp greetings only. No names, no company names, no real estate, rent, sale, or commission mentions. Under 12 words each. One per line.',
          },
          {
            role: 'user',
            content: `Generate ${count} natural English/Salam greeting variations.`,
          },
        ],
      }),
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!res.ok) return [...FALLBACK_GREETING_TEMPLATES];
    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const raw = json.choices?.[0]?.message?.content || '';
    const cleaned = sanitizeGreetings(raw.split(/\r?\n/));
    return cleaned.length > 0 ? cleaned.slice(0, count) : [...FALLBACK_GREETING_TEMPLATES];
  } catch {
    return [...FALLBACK_GREETING_TEMPLATES];
  }
}
