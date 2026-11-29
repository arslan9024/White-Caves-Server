import type {
  ExtractedPropertyLead,
  PartnerAgentConversationAnalysis,
} from './ninaAgentIntelTypes';

/**
 * Normalizes phone string to E.164 (+971...)
 */
export function normalizePhone(raw: string): string {
  if (!raw) return '';
  let cleaned = raw.replace(/[^\d+]/g, '');
  if (cleaned.startsWith('00')) cleaned = '+' + cleaned.slice(2);
  if (cleaned.startsWith('05') && cleaned.length === 10) cleaned = '+971' + cleaned.slice(1);
  if (!cleaned.startsWith('+') && cleaned.length >= 9) {
    if (cleaned.startsWith('971')) cleaned = '+' + cleaned;
    else if (cleaned.startsWith('5')) cleaned = '+971' + cleaned;
    else cleaned = '+' + cleaned;
  }
  return cleaned;
}

/**
 * Pure FP Function: Extracts emails and mobile phone numbers from conversational text.
 */
export function extractContactsFromText(text: string): {
  emails: string[];
  phones: string[];
} {
  if (!text) return { emails: [], phones: [] };

  // 1. Email Regex
  const emailRegex = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
  const emails = Array.from(new Set(text.match(emailRegex) || [])).map((e) => e.toLowerCase());

  // 2. Phone Regex (UAE + International mobile numbers, e.g. 05x, +9715x, 9715x)
  const phoneRegex = /(?:\+?971|0)?\s*5[0-9](?:[\s-]*\d){7}/g;
  const rawPhones = text.match(phoneRegex) || [];
  const phones = Array.from(
    new Set(rawPhones.map((p) => normalizePhone(p)).filter((p) => p.length >= 10))
  );

  return { emails, phones };
}

/**
 * Pure FP Function: Parses lines or message blocks to construct typed lead records.
 */
export function parseLeadsFromPartnerChat(
  messages: Array<{ sender?: string; text: string; timestamp?: string }>,
  partnerName = 'Agent Imran',
  partnerPhone = '+971554206562'
): PartnerAgentConversationAnalysis {
  const allLeads: ExtractedPropertyLead[] = [];
  const allEmails = new Set<string>();
  const allPhones = new Set<string>();

  for (const msg of messages) {
    const text = msg.text || '';
    const { emails, phones } = extractContactsFromText(text);

    emails.forEach((e) => allEmails.add(e));
    phones.forEach((p) => allPhones.add(p));

    // Analyze lines or combined block for lead intent
    const isOwnerOrLandlord = /\b(owner|landlord|lessor|seller|vendor|selling|villa|unit|plot)\b/i.test(text);
    const isTenant = /\b(tenant|rent|rental|lease|cheque)\b/i.test(text);
    const isBuyer = /\b(buyer|buy|purchase|investor|cash)\b/i.test(text);

    let type: ExtractedPropertyLead['type'] = 'UNKNOWN';
    let dealType: ExtractedPropertyLead['dealType'] = 'LEASING';

    if (/\b(seller|selling|for sale|sale)\b/i.test(text)) {
      type = 'SELLER';
      dealType = 'SALE';
    } else if (/\b(buyer|cash buyer)\b/i.test(text)) {
      type = 'BUYER';
      dealType = 'SALE';
    } else if (/\b(landlord|owner)\b/i.test(text)) {
      type = 'LANDLORD';
      dealType = 'LEASING';
    } else if (isTenant) {
      type = 'TENANT';
      dealType = 'LEASING';
    } else if (isBuyer) {
      type = 'BUYER';
      dealType = 'SALE';
    } else if (isOwnerOrLandlord) {
      type = 'LANDLORD';
      dealType = 'LEASING';
    }

    // Extract bedrooms
    let bedrooms: number | undefined;
    const brMatch = text.match(/(\d+)\s*(?:bed|br|bhk|bedroom)/i);
    if (brMatch) bedrooms = parseInt(brMatch[1], 10);

    // Extract community or cluster
    let community = 'DAMAC Hills 2';
    if (/\b(damac hills 2|dh2|akoya oxygen|akoya)\b/i.test(text)) {
      community = 'DAMAC Hills 2';
    }

    // Extract cluster name if present
    let cluster: string | undefined;
    const clusterMatch = text.match(
      /\b(pacifica|clivia|aster|coursetia|primrose|sanctuary|amazon|zinnia|aquilegia|janusia|basswood|avencia|vardon|camellia|sycamore)\b/i
    );
    if (clusterMatch) cluster = clusterMatch[1].toUpperCase();

    // If phones or emails were extracted, create structured leads
    if (phones.length > 0 || emails.length > 0) {
      const maxCount = Math.max(phones.length, emails.length);
      for (let i = 0; i < maxCount; i++) {
        allLeads.push({
          type,
          dealType,
          community,
          cluster,
          bedrooms,
          phoneE164: phones[i] || phones[0],
          email: emails[i] || emails[0],
          rawSnippet: text.slice(0, 160),
        });
      }
    }
  }

  const landlordsFound = allLeads.filter((l) => l.type === 'LANDLORD').length;
  const tenantsFound = allLeads.filter((l) => l.type === 'TENANT').length;
  const sellersFound = allLeads.filter((l) => l.type === 'SELLER').length;
  const buyersFound = allLeads.filter((l) => l.type === 'BUYER').length;

  return {
    partnerName,
    partnerPhoneE164: normalizePhone(partnerPhone),
    totalMessagesAnalyzed: messages.length,
    extractedLeads: allLeads,
    extractedEmails: Array.from(allEmails),
    extractedPhones: Array.from(allPhones),
    coHuntingSummary: {
      landlordsFound,
      tenantsFound,
      sellersFound,
      buyersFound,
    },
  };
}
