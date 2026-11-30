/**
 * Pure Functional Campaign Row Transformers
 *
 * Transforms Prisma Lead records into clean, public-safe rows for
 * Google Sheets sync and multi-tab Excel (.xlsx) exports.
 * Strictly strips unitNumber, villaNumber, and plotNumber from external/public exports.
 */

export interface CampaignLeadRecord {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  status: string;
  source: string;
  budget: number | null;
  budgetCurrency: string;
  campaignStream: string;
  campaignBatchName: string | null;
  referredBy: string | null;
  emailDeliveryStatus: string | null;
  lastCampaignTouchAt: Date | string | null;
  notes?: string | null;
  createdAt: Date | string;
}

export const EMAIL_CAMPAIGN_HEADERS = [
  'Lead ID',
  'Name',
  'Email',
  'Phone',
  'Batch Name',
  'Delivery Status',
  'Lead Status',
  'Last Touch',
  'Created At',
] as const;

export const PART_1_HEADERS = [
  'Lead ID',
  'Name',
  'Phone',
  'Email',
  'Source',
  'Budget',
  'Currency',
  'Lead Status',
  'Batch Name',
  'Created At',
] as const;

export const IMRAN_LEAD_HEADERS = [
  'Lead ID',
  'Name',
  'Phone',
  'Email',
  'Referred By',
  'Budget',
  'Currency',
  'Lead Status',
  'Batch Name',
  'Created At',
] as const;

/**
 * Normalizes a phone string into E.164-friendly digits (defaults UAE +971 when local 05x/5x).
 */
export function normalizePhone(raw: string | null | undefined): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return '';
  if (hasPlus) return `+${digits}`;
  if (digits.startsWith('00')) return `+${digits.slice(2)}`;
  if (digits.startsWith('971')) return `+${digits}`;
  if (digits.startsWith('05') && digits.length === 10) return `+971${digits.slice(1)}`;
  if (digits.startsWith('5') && digits.length === 9) return `+971${digits}`;
  return `+${digits}`;
}

/**
 * Strips any unitNumber / villaNumber / plotNumber tokens from free-text fields
 * so external/public exports never leak exact unit identifiers.
 */
export function stripUnitIdentifiers(text: string | null | undefined): string {
  if (!text) return '';
  return text
    .replace(/\b(unitNumber|villaNumber|plotNumber|unit\s*#?|villa\s*#?|plot\s*#?)\s*[:=]?\s*[A-Za-z0-9-]+/gi, '[REDACTED]')
    .trim();
}

function formatIso(val: Date | string | null | undefined): string {
  if (!val) return '';
  const d = val instanceof Date ? val : new Date(val);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString();
}

export function toEmailCampaignRow(lead: CampaignLeadRecord): (string | number)[] {
  return [
    lead.id,
    stripUnitIdentifiers(lead.name),
    lead.email ?? '',
    normalizePhone(lead.phone),
    lead.campaignBatchName ?? '',
    lead.emailDeliveryStatus ?? 'PENDING',
    lead.status,
    formatIso(lead.lastCampaignTouchAt),
    formatIso(lead.createdAt),
  ];
}

export function toPart1Row(lead: CampaignLeadRecord): (string | number)[] {
  return [
    lead.id,
    stripUnitIdentifiers(lead.name),
    normalizePhone(lead.phone),
    lead.email ?? '',
    lead.source,
    lead.budget ?? '',
    lead.budgetCurrency || 'AED',
    lead.status,
    lead.campaignBatchName ?? '',
    formatIso(lead.createdAt),
  ];
}

export function toImranLeadRow(lead: CampaignLeadRecord): (string | number)[] {
  return [
    lead.id,
    stripUnitIdentifiers(lead.name),
    normalizePhone(lead.phone),
    lead.email ?? '',
    lead.referredBy ?? 'IMRAN',
    lead.budget ?? '',
    lead.budgetCurrency || 'AED',
    lead.status,
    lead.campaignBatchName ?? '',
    formatIso(lead.createdAt),
  ];
}
