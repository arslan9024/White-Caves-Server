export type InquiryRole = 'TENANT' | 'LANDLORD' | 'UNKNOWN';

const TENANT_REGEX = /\b(rent|renting|lease|tenant|move.?in|monthly|cheques|looking to rent)\b/i;
const LANDLORD_REGEX = /\b(sell|selling|owner|landlord|my villa|my unit|title deed|list my)\b/i;

export function classifyInquiryRole(messageText: string): {
  role: InquiryRole;
  routeTo: string;
} {
  const text = (messageText || '').trim();
  if (TENANT_REGEX.test(text)) {
    return { role: 'TENANT', routeTo: 'Daisy (MGR-05-2)' };
  }
  if (LANDLORD_REGEX.test(text)) {
    return { role: 'LANDLORD', routeTo: 'Nina (Landlord Desk)' };
  }
  return { role: 'UNKNOWN', routeTo: 'Nina (Triage)' };
}
