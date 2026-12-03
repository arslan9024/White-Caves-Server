import type {
  ExtractedPropertyLead,
  PartnerAgentConversationAnalysis,
} from './ninaAgentIntelTypes';
import {
  resolveDh2ClusterCode,
  OFFICIAL_DAMAC_PMS_CODES,
  BROKER_WHATSAPP_SLANG_AND_TYPOS,
} from './dh2ClusterCodeDictionaries';

/**
 * Normalizes phone string to clean E.164 (+971...)
 * Handles messy inputs, spaces, hyphens, and leading zero formats.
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
 * Canonical DAMAC Hills 2 cluster dictionary supporting full names & broker short codes
 */
export const DH2_CLUSTER_CODE_MAP: Record<string, string> = {
  // Short codes & abbreviations
  VRD: 'VARDON',
  VRDN: 'VARDON',
  CAM: 'CAMELIA',
  CML: 'CAMELIA',
  ALB: 'ALBIZIA',
  ALBZ: 'ALBIZIA',
  PAC: 'PACIFICA',
  PCFC: 'PACIFICA',
  AMZ: 'AMAZON',
  AMZN: 'AMAZON',
  CLR: 'CLARET',
  CLRT: 'CLARET',
  JAN: 'JANUSIA',
  JNS: 'JANUSIA',
  CRT: 'COURSETIA',
  COUR: 'COURSETIA',
  ZIN: 'ZINNIA',
  ZNN: 'ZINNIA',
  PRI: 'PRIMROSE',
  PRM: 'PRIMROSE',
  SNC: 'SANCTUARY',
  SNCT: 'SANCTUARY',
  AST: 'ASTER',
  AQU: 'AQUILEGIA',
  AQL: 'AQUILEGIA',
  BAS: 'BASSWOOD',
  BSW: 'BASSWOOD',
  AVN: 'AVENCIA',
  SYC: 'SYCAMORE',
  SYCM: 'SYCAMORE',
  MIM: 'MIMOSA',
  JUN: 'JUNIPER',
  MUL: 'MULBERRY',
  RHOD: 'RHODODENDRON',
  CIN: 'CINNA',
};

/**
 * Extracts emails and mobile phone numbers from conversational text.
 */
export function extractContactsFromText(text: string): {
  emails: string[];
  phones: string[];
} {
  if (!text) return { emails: [], phones: [] };

  const emailRegex = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
  const emails = Array.from(new Set(text.match(emailRegex) || [])).map((e: any) => e.toLowerCase());

  // Phone Regex (UAE + International mobile numbers, e.g. 05x, +9715x, 9715x)
  const phoneRegex = /(?:\+?971|0)?\s*5[0-9](?:[\s-]*\d){7}/g;
  const rawPhones = text.match(phoneRegex) || [];
  const phones = Array.from(
    new Set(rawPhones.map((p: any) => normalizePhone(p)).filter((p: any) => p.length >= 10))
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

    emails.forEach((e: any) => allEmails.add(e));
    phones.forEach((p: any) => allPhones.add(p));

    const isOwnerOrLandlord = /\b(owner|landlord|lessor|seller|vendor|selling|villa|unit|plot|th|townhouse)\b/i.test(text);
    const isTenant = /\b(tenant|rent|rental|lease|cheque|cheques)\b/i.test(text);
    const isBuyer = /\b(buyer|buy|purchase|investor|cash)\b/i.test(text);

    let type: ExtractedPropertyLead['type'] = 'UNKNOWN';
    let dealType: ExtractedPropertyLead['dealType'] = 'LEASING';

    if (/\b(seller|selling|for sale|sale|resale)\b/i.test(text)) {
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

    // Extract bedrooms (e.g. 3 bed, 4br, 3bhk, 3 bedroom)
    let bedrooms: number | undefined;
    const brMatch = text.match(/(\d+)\s*(?:bed|br|bhk|bedroom)/i);
    if (brMatch) bedrooms = parseInt(brMatch[1], 10);

    // Extract unit / villa number (e.g. VRD-312, Villa 245, Plot 108, Unit 45)
    let unitOrVilla: string | undefined;
    const unitMatch = text.match(/\b(?:unit|villa|plot|no|#)?\s*([A-Za-z]{2,4}[-\s]?\d{2,4}|\d{2,4}[-\s]?[A-Za-z]{1,2})\b/i);
    if (unitMatch && !/^(?:202[0-9]|19[0-9]{2})$/.test(unitMatch[1])) {
      unitOrVilla = unitMatch[1].trim().toUpperCase().replace(/\s+/g, '-');
    }

    // Extract community or cluster
    const community = 'DAMAC Hills 2';
    let cluster: string | undefined;

    // 1. Try full cluster names
    const clusterMatch = text.match(
      /\b(pacifica|clivia|aster|coursetia|primrose|sanctuary|sanctnary|amazon|amazonia|zinnia|aquilegia|janusia|basswood|avencia|vardon|camellia|camelia|sycamore|mimosa|juniper|mulberry|trixis|victoria|viridis|hawthorn|centaury|odora|paloverde|acuna|amargo|amora|fiora|navitas)\b/i
    );
    if (clusterMatch) {
      const resolved = resolveDh2ClusterCode(clusterMatch[1]);
      cluster = resolved ? resolved.canonicalName : clusterMatch[1].toUpperCase();
    } else {
      // 2. Try short codes & broker WhatsApp slang (3-letter official or 3-4 letter slang/typos)
      const words = text.split(/[\s,/:;()]+/);
      for (const w of words) {
        const cleanWord = w.replace(/[^A-Za-z0-9]/g, '');
        const resolved = resolveDh2ClusterCode(cleanWord);
        if (resolved) {
          cluster = resolved.canonicalName;
          break;
        }
      }

      // 3. Fallback: extract prefix from unit/villa (e.g. VRD-312 -> VARDON)
      if (!cluster && unitOrVilla) {
        const prefix = unitOrVilla.split(/[-0-9]/)[0].toUpperCase();
        const resolvedPrefix = resolveDh2ClusterCode(prefix);
        if (resolvedPrefix) {
          cluster = resolvedPrefix.canonicalName;
        }
      }
    }

    // If phones or emails were extracted, create structured leads
    if (phones.length > 0 || emails.length > 0) {
      const maxCount = Math.max(phones.length, emails.length);
      for (let i = 0; i < maxCount; i++) {
        allLeads.push({
          type,
          dealType,
          community,
          cluster: cluster || 'DAMAC Hills 2',
          unitOrVilla,
          bedrooms,
          phoneE164: phones[i] || phones[0],
          email: emails[i] || emails[0],
          rawSnippet: text.slice(0, 160),
        });
      }
    }
  }

  const landlordsFound = allLeads.filter((l: any) => l.type === 'LANDLORD').length;
  const tenantsFound = allLeads.filter((l: any) => l.type === 'TENANT').length;
  const sellersFound = allLeads.filter((l: any) => l.type === 'SELLER').length;
  const buyersFound = allLeads.filter((l: any) => l.type === 'BUYER').length;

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
