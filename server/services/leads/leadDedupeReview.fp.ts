/**
 * leadDedupeReview.fp.ts — Pure FP matching, canonical survivorship,
 * quarantine phone classification, and fail-closed masked DTO projection.
 * AEG-042 (< 350 lines) | AEG-046 (Pure FP, zero I/O) | AEG-043-P | AEG-051
 */

import {
  isValidUaeMobileDigits,
  maskPhoneForLog,
  salvagePhoneDigits,
  toE164,
} from '../../../shared/phone/index.js';

export const DUPLICATE_PHONE_COLLISION_TAG = 'duplicate_phone_collision' as const;
export const PHONE_QUARANTINED_TAG = 'phone_quarantined' as const;
export const MERGED_DUPLICATE_TAG = 'merged_duplicate' as const;
export const QUARANTINE_RESOLVED_TAG = 'quarantine_resolved' as const;
export const QUARANTINE_ARCHIVED_TAG = 'quarantine_archived' as const;

export const PRESERVED_ROLE_TAGS = ['LANDLORD', 'TENANT', 'BUYER', 'SELLER', 'OTHER'] as const;

export type QuarantineClassification =
  | 'RECOVERABLE_UAE'
  | 'RECOVERABLE_INTL'
  | 'LANDLINE'
  | 'SHORT_CODE'
  | 'INVALID';

export interface LeadDedupeRecord {
  readonly id: string;
  readonly name: string;
  readonly email: string | null;
  readonly phone: string | null;
  readonly tenantPhone: string | null;
  readonly status: string;
  readonly source: string;
  readonly score: number;
  readonly budget: number | null;
  readonly notes: string | null;
  readonly tags: readonly string[];
  readonly roles: readonly string[];
  readonly isPastClient: boolean;
  readonly community: string | null;
  readonly linkedPropertyId: string | null;
  readonly createdAt: Date;
  readonly dealHistoryCount?: number;
}

export interface MaskedLeadQueueDto {
  readonly id: string;
  readonly name: string;
  readonly maskedPhone: string;
  readonly status: string;
  readonly source: string;
  readonly score: number;
  readonly roles: readonly string[];
  readonly tags: readonly string[];
  readonly isPastClient: boolean;
  readonly dealHistoryCount: number;
  readonly createdAtIso: string;
}

export interface DedupeCollisionCluster {
  readonly canonicalPhoneMasked: string;
  readonly canonicalPhoneE164: string;
  readonly suggestedSurvivorId: string;
  readonly duplicateIds: readonly string[];
  readonly members: readonly MaskedLeadQueueDto[];
}

export interface QuarantineQueueItem {
  readonly lead: MaskedLeadQueueDto;
  readonly classification: QuarantineClassification;
  readonly suggestedE164Masked: string | null;
  readonly salvageReason: string | null;
}

export interface SurvivorshipMergePlan {
  readonly survivorId: string;
  readonly duplicateIds: readonly string[];
  readonly canonicalPhoneE164: string | null;
  readonly mergedRoles: readonly string[];
  readonly mergedTags: readonly string[];
  readonly mergedEmail: string | null;
  readonly mergedBudget: number | null;
  readonly mergedScore: number;
  readonly mergedIsPastClient: boolean;
  readonly mergedCommunity: string | null;
  readonly mergedLinkedPropertyId: string | null;
  readonly mergedNotes: string | null;
}

const UAE_LANDLINE_RE = /^(?:971[234679]\d{7}|0[234679]\d{7})$/;

export function toMaskedQueueDto(lead: LeadDedupeRecord): MaskedLeadQueueDto {
  const rawPhone = lead.tenantPhone || lead.phone;
  return {
    id: lead.id,
    name: lead.name,
    maskedPhone: maskPhoneForLog(rawPhone),
    status: lead.status,
    source: lead.source,
    score: lead.score,
    roles: [...lead.roles],
    tags: [...lead.tags],
    isPastClient: lead.isPastClient,
    dealHistoryCount: lead.dealHistoryCount ?? 0,
    createdAtIso: lead.createdAt.toISOString(),
  };
}

/**
 * Ranks candidate leads for canonical survivorship:
 * 1. Highest deal/activity/offer history count
 * 2. Existing past client flag
 * 3. Highest lead score
 * 4. Non-empty email
 * 5. Earliest createdAt (oldest canonical record)
 */
export function compareSurvivorPriority(a: LeadDedupeRecord, b: LeadDedupeRecord): number {
  const dealDiff = (b.dealHistoryCount ?? 0) - (a.dealHistoryCount ?? 0);
  if (dealDiff !== 0) return dealDiff;

  if (a.isPastClient !== b.isPastClient) return a.isPastClient ? -1 : 1;

  const scoreDiff = b.score - a.score;
  if (scoreDiff !== 0) return scoreDiff;

  const aEmail = Boolean(a.email?.trim());
  const bEmail = Boolean(b.email?.trim());
  if (aEmail !== bEmail) return aEmail ? -1 : 1;

  return a.createdAt.getTime() - b.createdAt.getTime();
}

export function groupDuplicateCollisionClusters(
  leads: readonly LeadDedupeRecord[],
): DedupeCollisionCluster[] {
  const byE164 = new Map<string, LeadDedupeRecord[]>();

  for (const lead of leads) {
    const e164 = toE164(lead.tenantPhone) ?? toE164(lead.phone);
    if (!e164) continue;
    const list = byE164.get(e164);
    if (list) {
      list.push(lead);
    } else {
      byE164.set(e164, [lead]);
    }
  }

  const clusters: DedupeCollisionCluster[] = [];
  for (const [e164, members] of byE164.entries()) {
    if (members.length < 2) continue;
    const sorted = [...members].sort(compareSurvivorPriority);
    const survivor = sorted[0];
    const duplicates = sorted.slice(1);
    clusters.push({
      canonicalPhoneMasked: maskPhoneForLog(e164),
      canonicalPhoneE164: e164,
      suggestedSurvivorId: survivor.id,
      duplicateIds: duplicates.map((d) => d.id),
      members: sorted.map(toMaskedQueueDto),
    });
  }

  return clusters.sort((a, b) => b.members.length - a.members.length);
}

export function buildSurvivorshipMergePlan(
  survivor: LeadDedupeRecord,
  duplicates: readonly LeadDedupeRecord[],
): SurvivorshipMergePlan {
  const all = [survivor, ...duplicates];

  const roleSet = new Set<string>();
  const tagSet = new Set<string>();
  for (const item of all) {
    for (const r of item.roles) {
      const upper = r.trim().toUpperCase();
      if (upper) roleSet.add(upper);
    }
    for (const t of item.tags) {
      const trimmed = t.trim();
      if (trimmed && trimmed !== DUPLICATE_PHONE_COLLISION_TAG) {
        tagSet.add(trimmed);
      }
      const upper = trimmed.toUpperCase();
      if ((PRESERVED_ROLE_TAGS as readonly string[]).includes(upper)) {
        roleSet.add(upper);
      }
    }
  }

  const canonicalPhoneE164 =
    all.map((l) => toE164(l.tenantPhone) ?? toE164(l.phone)).find((p): p is string => Boolean(p)) ??
    null;

  const mergedEmail = all.find((l) => Boolean(l.email?.trim()))?.email?.trim() ?? null;
  const mergedBudget = all.find((l) => typeof l.budget === 'number' && l.budget > 0)?.budget ?? null;
  const mergedScore = all.reduce((max, l) => Math.max(max, l.score), 0);
  const mergedIsPastClient = all.some((l) => l.isPastClient);
  const mergedCommunity = all.find((l) => Boolean(l.community?.trim()))?.community?.trim() ?? null;
  const mergedLinkedPropertyId = all.find((l) => Boolean(l.linkedPropertyId))?.linkedPropertyId ?? null;

  const noteParts = all
    .map((l) => l.notes?.trim())
    .filter((n): n is string => Boolean(n));
  const mergedNotes = noteParts.length > 0 ? Array.from(new Set(noteParts)).join('\n---\n') : null;

  return {
    survivorId: survivor.id,
    duplicateIds: duplicates.map((d) => d.id),
    canonicalPhoneE164,
    mergedRoles: Array.from(roleSet),
    mergedTags: Array.from(tagSet),
    mergedEmail,
    mergedBudget,
    mergedScore,
    mergedIsPastClient,
    mergedCommunity,
    mergedLinkedPropertyId,
    mergedNotes,
  };
}

export function classifyQuarantinedPhone(rawPhone: string | null | undefined): {
  readonly classification: QuarantineClassification;
  readonly suggestedE164: string | null;
  readonly salvageReason: string | null;
} {
  const raw = String(rawPhone ?? '').trim();
  const digits = raw.replace(/\D/g, '');

  if (!digits) {
    return { classification: 'INVALID', suggestedE164: null, salvageReason: null };
  }

  if (digits.length <= 6) {
    return { classification: 'SHORT_CODE', suggestedE164: null, salvageReason: null };
  }

  if (UAE_LANDLINE_RE.test(digits)) {
    return { classification: 'LANDLINE', suggestedE164: null, salvageReason: null };
  }

  const salvaged = salvagePhoneDigits(raw);
  if (salvaged) {
    const isUae = isValidUaeMobileDigits(salvaged.digits);
    return {
      classification: isUae ? 'RECOVERABLE_UAE' : 'RECOVERABLE_INTL',
      suggestedE164: salvaged.e164,
      salvageReason: salvaged.salvageReason ?? 'normalized_e164',
    };
  }

  return { classification: 'INVALID', suggestedE164: null, salvageReason: null };
}

export function toQuarantineQueueItem(lead: LeadDedupeRecord): QuarantineQueueItem {
  const classified = classifyQuarantinedPhone(lead.tenantPhone || lead.phone);
  return {
    lead: toMaskedQueueDto(lead),
    classification: classified.classification,
    suggestedE164Masked: classified.suggestedE164 ? maskPhoneForLog(classified.suggestedE164) : null,
    salvageReason: classified.salvageReason,
  };
}
