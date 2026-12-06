import fs from 'fs';
import path from 'path';

export type NinaLeadType = 'LANDLORD' | 'TENANT' | 'BUYER' | 'SELLER';

export interface LeadTypeStyleProfile {
  sampleCount: number;
  topGreeting: string;
  topClosing: string;
  commonPhrases: string[];
}

export interface NinaStyleProfile {
  updatedAt: string;
  totalMessagesAnalyzed: number;
  byLeadType: Record<NinaLeadType, LeadTypeStyleProfile>;
}

const STYLE_PROFILE_PATH = path.resolve(process.cwd(), 'data', 'nina-style-profile.json');

const DEFAULT_STYLE: Record<NinaLeadType, LeadTypeStyleProfile> = {
  LANDLORD: {
    sampleCount: 0,
    topGreeting: 'Assalamu Alaikum / Hello',
    topClosing: 'Please let us know so we can match it with our active clients.',
    commonPhrases: [],
  },
  SELLER: {
    sampleCount: 0,
    topGreeting: 'Assalamu Alaikum / Hello',
    topClosing: 'Please let us know your asking price and availability.',
    commonPhrases: [],
  },
  TENANT: {
    sampleCount: 0,
    topGreeting: 'Assalamu Alaikum / Hello',
    topClosing: 'We have verified units available and would love to share options.',
    commonPhrases: [],
  },
  BUYER: {
    sampleCount: 0,
    topGreeting: 'Assalamu Alaikum / Hello',
    topClosing: 'We have verified options available and can arrange a viewing.',
    commonPhrases: [],
  },
};

export function classifyMessageLeadType(text: string): NinaLeadType {
  if (/\b(seller|selling|for sale|resale|asking price)\b/i.test(text)) return 'SELLER';
  if (/\b(buyer|buy|purchase|cash buyer|investor)\b/i.test(text)) return 'BUYER';
  if (/\b(tenant|rent|rental|lease|cheque|cheques)\b/i.test(text)) return 'TENANT';
  return 'LANDLORD';
}

function extractGreeting(text: string): string | null {
  const match = text.match(/^(Assalamu Alaikum[^,\n]*|Salam[^,\n]*|Hello[^,\n]*|Hi[^,\n]*|Good (?:morning|afternoon|evening)[^,\n]*)/i);
  return match ? match[1].trim() : null;
}

export function analyzeConversationStyles(
  messages: Array<{ body?: string; text?: string; direction?: string }>
): NinaStyleProfile {
  const buckets: Record<NinaLeadType, string[]> = {
    LANDLORD: [],
    SELLER: [],
    TENANT: [],
    BUYER: [],
  };

  for (const msg of messages) {
    const content = String(msg.body || msg.text || '').trim();
    if (!content) continue;
    const lt = classifyMessageLeadType(content);
    buckets[lt].push(content);
  }

  const byLeadType = {} as Record<NinaLeadType, LeadTypeStyleProfile>;
  (Object.keys(buckets) as NinaLeadType[]).forEach((lt) => {
    const texts = buckets[lt];
    const greetingCounts = new Map<string, number>();
    for (const t of texts) {
      const g = extractGreeting(t);
      if (g) greetingCounts.set(g, (greetingCounts.get(g) || 0) + 1);
    }
    const topGreeting =
      Array.from(greetingCounts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ||
      DEFAULT_STYLE[lt].topGreeting;

    byLeadType[lt] = {
      sampleCount: texts.length,
      topGreeting,
      topClosing: DEFAULT_STYLE[lt].topClosing,
      commonPhrases: texts.slice(0, 3).map((t) => t.slice(0, 120)),
    };
  });

  return {
    updatedAt: new Date().toISOString(),
    totalMessagesAnalyzed: messages.length,
    byLeadType,
  };
}

export async function learnStyleFromAllConversations(
  prismaClient: any,
  options: { limit?: number; persist?: boolean } = {}
): Promise<NinaStyleProfile> {
  const limit = options.limit ?? 500;
  let messages: Array<{ body?: string; text?: string; direction?: string }> = [];
  try {
    messages = await prismaClient.nadiaMessage.findMany({
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
  } catch {
    messages = [];
  }

  const profile = analyzeConversationStyles(messages || []);
  if (options.persist !== false) {
    try {
      fs.mkdirSync(path.dirname(STYLE_PROFILE_PATH), { recursive: true });
      fs.writeFileSync(STYLE_PROFILE_PATH, JSON.stringify(profile, null, 2), 'utf8');
    } catch {
      // non-fatal if disk is read-only
    }
  }
  return profile;
}

export function getLearnedStyleProfile(): NinaStyleProfile {
  try {
    if (fs.existsSync(STYLE_PROFILE_PATH)) {
      return JSON.parse(fs.readFileSync(STYLE_PROFILE_PATH, 'utf8')) as NinaStyleProfile;
    }
  } catch {
    // fallback to default
  }
  return {
    updatedAt: new Date(0).toISOString(),
    totalMessagesAnalyzed: 0,
    byLeadType: DEFAULT_STYLE,
  };
}

export function formatOutreachWithLearnedStyle(
  leadType: NinaLeadType,
  greetingName: string,
  clusterName: string
): string {
  const profile = getLearnedStyleProfile();
  const style = profile.byLeadType[leadType] || DEFAULT_STYLE[leadType];
  if (leadType === 'TENANT' || leadType === 'BUYER') {
    return (
      `${style.topGreeting} ${greetingName},\n` +
      `Greetings from White Caves Real Estate (DAMAC Hills 2 Specialist Desk).\n` +
      `We received your ${leadType === 'BUYER' ? 'purchase' : 'rental'} inquiry for ${clusterName} — ` +
      `${style.topClosing}`
    );
  }
  return (
    `${style.topGreeting} ${greetingName},\n` +
    `Greetings from White Caves Real Estate (DAMAC Hills 2 Specialist Desk).\n` +
    `We are checking in regarding your property in ${clusterName} — ` +
    `is it currently available for rent or sale? ${style.topClosing}`
  );
}
