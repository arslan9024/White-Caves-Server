/**
 * contactNormalizer.fp.ts — Pure FP module (AEG-046, AEG-042 < 350 lines)
 *
 * Normalizes Google People API (`goraha bot` 2021–2026) contacts into
 * canonical Lead records with E.164 phones, multi-role classification,
 * DH2 cluster detection, and AEG-043-P privacy masking.
 */

import { normalizeUaePhone } from '../ai/leadDeduplicator.fp.js';

export type LeadRole = 'TENANT' | 'LANDLORD' | 'BUYER' | 'SELLER' | 'OTHER';

export interface GooglePersonPayload {
  resourceName?: string | null;
  names?: Array<{ displayName?: string | null }>;
  phoneNumbers?: Array<{ value?: string | null; canonicalForm?: string | null }>;
  emailAddresses?: Array<{ value?: string | null }>;
  biographies?: Array<{ value?: string | null }>;
  organizations?: Array<{ name?: string | null; title?: string | null }>;
  memberships?: Array<{
    contactGroupMembership?: { contactGroupResourceName?: string | null };
  }>;
  metadata?: {
    sources?: Array<{ updateTime?: string | null }>;
  };
}

export interface NormalizedContactLead {
  googleResourceName: string;
  name: string;
  phoneE164: string | null;
  email: string | null;
  roles: LeadRole[];
  legacyYear: number | null;
  isPastClient: boolean;
  community: string | null;
  cluster: string | null;
  notes: string | null;
  source: 'GOOGLE_CONTACTS_GORAHA_BOT';
  scoreTier: 'warm' | 'cold' | 'inactive';
  campaignTrack: string | null;
}

export const DH2_CLUSTERS = [
  'primrose',
  'vardon',
  'claret',
  'juniper',
  'viridis',
  'centaury',
  'victoria',
  'janusia',
  'aster',
  'coursetia',
  'sycamore',
  'albizia',
  'avencia',
  'amargo',
  'basswood',
  'mimosa',
  'navitas',
  'odora',
  'pacifica',
  'sanctnary',
  'sanctuary',
  'trixis',
  'zinnia',
] as const;

const SENSITIVE_PATTERNS: RegExp[] = [
  /\b(?:dewa\s+premise|door|unit|villa|plot|sd|dewa|premise|municipality)\s*(?:no|number|#)?\s*[:\-]?\s*[a-z0-9\-\/]+/gi,
];

/**
 * Mask unit/plot/DEWA/municipality numbers in notes per AEG-043-P.
 */
export function maskSensitiveNoteFields(text: string): string {
  let masked = text;
  for (const pattern of SENSITIVE_PATTERNS) {
    masked = masked.replace(pattern, '[REDACTED_UNIT_ID]');
  }
  return masked.trim();
}

/**
 * Normalize phone to E.164, defaulting to UAE (+971) via leadDeduplicator.fp.ts.
 */
export function normalizeContactPhone(raw?: string | null): string | null {
  if (!raw) return null;
  const uae = normalizeUaePhone(raw);
  if (uae) return uae;

  const trimmed = raw.trim();
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length >= 8 && digits.length <= 15) {
    return `+${digits}`;
  }
  return null;
}

/**
 * Extract legacy year (2021–2026) from metadata updateTime or biography text.
 */
export function extractLegacyYear(person: GooglePersonPayload): number | null {
  const updateTime = person.metadata?.sources?.[0]?.updateTime;
  if (updateTime) {
    const year = new Date(updateTime).getUTCFullYear();
    if (year >= 2021 && year <= 2026) return year;
  }
  const bio = person.biographies?.map((b) => b.value ?? '').join(' ') ?? '';
  const match = bio.match(/\b(202[1-6])\b/);
  return match ? Number(match[1]) : null;
}

/**
 * Detect DH2 community and specific cluster from notes/memberships.
 */
export function detectDh2Cluster(text: string): {
  community: string | null;
  cluster: string | null;
} {
  const lower = text.toLowerCase();
  for (const cluster of DH2_CLUSTERS) {
    if (lower.includes(cluster)) {
      return {
        community: 'DAMAC_HILLS_2',
        cluster: cluster.toUpperCase(),
      };
    }
  }
  if (
    lower.includes('damac hills 2') ||
    lower.includes('dh2') ||
    lower.includes('akoya')
  ) {
    return { community: 'DAMAC_HILLS_2', cluster: null };
  }
  return { community: null, cluster: null };
}

/**
 * Classify multi-role array without overwriting historical roles.
 */
export function classifyContactRoles(
  text: string,
  existingRoles: LeadRole[] = []
): LeadRole[] {
  const lower = text.toLowerCase();
  const roleSet = new Set<LeadRole>(existingRoles);

  if (/\b(tenant|renter|leasing|ejari|rent)\b/.test(lower)) {
    roleSet.add('TENANT');
  }
  if (/\b(landlord|owner|lessor|title deed)\b/.test(lower)) {
    roleSet.add('LANDLORD');
  }
  if (/\b(buyer|purchaser|investor|looking to buy)\b/.test(lower)) {
    roleSet.add('BUYER');
  }
  if (/\b(seller|selling|vendor)\b/.test(lower)) {
    roleSet.add('SELLER');
  }
  if (
    roleSet.size === 0 ||
    /\b(broker|agent|maintenance|handyman|contractor)\b/.test(lower)
  ) {
    if (roleSet.size === 0) roleSet.add('OTHER');
  }

  return Array.from(roleSet);
}

/**
 * Normalize a Google People API person payload into a canonical Lead DTO.
 */
export function normalizeGooglePerson(
  person: GooglePersonPayload,
  existingRoles: LeadRole[] = []
): NormalizedContactLead | null {
  const resourceName = person.resourceName?.trim();
  if (!resourceName) return null;

  const name =
    person.names?.[0]?.displayName?.trim() || 'Unknown Contact';
  const rawPhone =
    person.phoneNumbers?.[0]?.canonicalForm ||
    person.phoneNumbers?.[0]?.value ||
    null;
  const phoneE164 = normalizeContactPhone(rawPhone);
  const email = person.emailAddresses?.[0]?.value?.trim().toLowerCase() || null;

  const bioText = person.biographies?.map((b) => b.value ?? '').join(' ') ?? '';
  const orgText =
    person.organizations
      ?.map((o) => `${o.name ?? ''} ${o.title ?? ''}`)
      .join(' ') ?? '';
  const groupText =
    person.memberships
      ?.map((m) => m.contactGroupMembership?.contactGroupResourceName ?? '')
      .join(' ') ?? '';

  const combinedText = `${name} ${bioText} ${orgText} ${groupText}`;
  const roles = classifyContactRoles(combinedText, existingRoles);
  const legacyYear = extractLegacyYear(person);
  const { community, cluster } = detectDh2Cluster(combinedText);

  const isPastClient =
    community === 'DAMAC_HILLS_2' ||
    /\b(closed|deal|past client|ejari|renewed|tenancy)\b/i.test(combinedText);

  const isPre2026Cold = legacyYear !== null && legacyYear < 2026 && !isPastClient;

  return {
    googleResourceName: resourceName,
    name,
    phoneE164,
    email,
    roles,
    legacyYear,
    isPastClient,
    community,
    cluster,
    notes: bioText ? maskSensitiveNoteFields(bioText) : null,
    source: 'GOOGLE_CONTACTS_GORAHA_BOT',
    scoreTier: isPre2026Cold ? 'inactive' : isPastClient ? 'warm' : 'cold',
    campaignTrack:
      community === 'DAMAC_HILLS_2' && isPastClient
        ? 'DH2_TENANCY_RENEWAL'
        : null,
  };
}
