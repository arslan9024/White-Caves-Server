// server/services/whatsapp/hotDealIntake.fp.ts (< 350 lines | AEG-042, AEG-043-P & AEG-046)
import type { LeadHeatTier } from './campaignDispatch.fp';

export const PRIMARY_MASTER_PHONE = '+971505760056' as const;

export type DealPartyRole = 'LANDLORD' | 'SELLER' | 'TENANT' | 'BUYER';

export type KycDocumentType =
  | 'EMIRATES_ID'
  | 'PASSPORT'
  | 'TITLE_DEED'
  | 'DLD_FORM_A'
  | 'DLD_FORM_B'
  | 'DLD_FORM_F'
  | 'EJARI_TENANCY'
  | 'OTHER';

export interface ExtractedOfferTerms {
  readonly askingOrOfferAed: number | null;
  readonly chequeCount: number | null;
  readonly targetDateText: string | null;
}

export interface ClassifiedKycDoc {
  readonly docType: KycDocumentType;
  readonly maskedFilename: string;
  readonly mimeType: string;
  readonly receivedAtIso: string;
}

export function shouldShiftToPrimaryMaster(heatTier: LeadHeatTier): boolean {
  return heatTier === 'WARM' || heatTier === 'HOT';
}

function sanitizeClusterName(clusterName: string): string {
  const cleaned = clusterName
    .replace(/\b(villa|unit|apt|apartment|plot|dewa|door)\s*#?\s*[a-z0-9-]+\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || 'DAMAC Hills 2';
}

export function buildMasterDocumentRequestCopy(
  role: DealPartyRole,
  clusterName: string
): string {
  const safeCluster = sanitizeClusterName(clusterName);
  if (role === 'LANDLORD' || role === 'SELLER') {
    const formLabel = role === 'SELLER' ? 'RERA Form A' : 'Leasing Authority';
    return (
      `Hello, this is the White Caves Senior Desk (${PRIMARY_MASTER_PHONE}) following up on your ${safeCluster} property. ` +
      `To proceed with qualified clients, please share your Title Deed, Emirates ID (or Passport), and signed ${formLabel}. ` +
      `Please keep personal IDs private to this official line.`
    );
  }
  const formLabel = role === 'BUYER' ? 'RERA Form B / F' : 'Tenancy Offer';
  return (
    `Hello, this is the White Caves Senior Desk (${PRIMARY_MASTER_PHONE}) following up on your ${safeCluster} requirement. ` +
    `To lock in your viewing and ${formLabel}, please share your Emirates ID (or Passport) along with your preferred AED budget and cheque/move-in terms.`
  );
}

export function extractNegotiationTerms(messages: readonly string[]): ExtractedOfferTerms {
  const joined = messages.join(' ');
  const aedMatch = joined.match(/(?:aed|dhs?)\s*([\d,]{4,10})|([\d,]{4,10})\s*(?:aed|dhs?)/i);
  const rawAed = aedMatch?.[1] ?? aedMatch?.[2] ?? null;
  const askingOrOfferAed = rawAed ? Number(rawAed.replace(/,/g, '')) : null;

  const chequeMatch = joined.match(/\b([1-9]|1[0-2])\s*(?:cheques?|chq)\b/i);
  const chequeCount = chequeMatch ? Number(chequeMatch[1]) : null;

  const dateMatch = joined.match(
    /\b(\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2}(?:st|nd|rd|th)?)\b/i
  );
  const targetDateText = dateMatch ? dateMatch[1] : null;

  return {
    askingOrOfferAed: Number.isFinite(askingOrOfferAed) ? askingOrOfferAed : null,
    chequeCount,
    targetDateText,
  };
}

function maskSensitiveFilename(filename: string): string {
  return filename
    .replace(/\d{3}-\d{4}-\d{7}-\d/g, '***-****-*******-*')
    .replace(/\b[A-Z]{1,2}\d{6,9}\b/g, '********')
    .replace(/\b(plot|unit|door|dewa)[_-]?\d+\b/gi, '$1-***');
}

export function classifyInboundDocumentType(
  filename: string,
  caption: string,
  mimeType: string
): ClassifiedKycDoc {
  const haystack = `${filename} ${caption}`.toLowerCase();
  let docType: KycDocumentType = 'OTHER';

  if (haystack.includes('emirates') || haystack.includes('eid')) docType = 'EMIRATES_ID';
  else if (haystack.includes('passport')) docType = 'PASSPORT';
  else if (haystack.includes('title deed') || haystack.includes('title_deed')) docType = 'TITLE_DEED';
  else if (haystack.includes('form a') || haystack.includes('form_a')) docType = 'DLD_FORM_A';
  else if (haystack.includes('form b') || haystack.includes('form_b')) docType = 'DLD_FORM_B';
  else if (haystack.includes('form f') || haystack.includes('form_f')) docType = 'DLD_FORM_F';
  else if (haystack.includes('ejari') || haystack.includes('tenancy')) docType = 'EJARI_TENANCY';

  return {
    docType,
    maskedFilename: maskSensitiveFilename(filename),
    mimeType,
    receivedAtIso: new Date(Date.now()).toISOString(),
  };
}
