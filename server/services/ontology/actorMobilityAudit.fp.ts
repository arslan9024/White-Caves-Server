/**
 * @file server/services/ontology/actorMobilityAudit.fp.ts
 * @description Pure functional helpers for AEG-043-P PII masking and DTO formatting
 *   of ActorMobilityAudit Prisma records.
 * @governance AEG-042 (< 350 lines), AEG-043-P (Privacy Masking), AEG-046 (Hybrid OOP/FP)
 */

import type { MaskedMobilityAuditEntry, MobilityActionKind } from './actorHydration.fp.js';
import type { RankTier } from './actorRankMobility.fp.js';

const AEG_043_P_TEXT_MASK = '***MASKED(AEG-043-P)***';

const EMAIL_PATTERN = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
const PHONE_PATTERN = /(?:\+?\d[\d\s\-()]{6,}\d)/g;

export interface RawActorMobilityAuditInput {
  readonly actorId: string;
  readonly actionType: MobilityActionKind;
  readonly previousRank: RankTier;
  readonly newRank: RankTier;
  readonly departmentId: string;
  readonly actorLabel?: string;
  readonly performedBy?: string;
  readonly reason?: string;
}

export interface MaskedActorMobilityAuditCreateData {
  readonly actorId: string;
  readonly actionType: string;
  readonly previousRank: string;
  readonly newRank: string;
  readonly departmentId: string;
  readonly actorLabelMasked: string;
  readonly performedByMasked: string;
  readonly reasonMasked: string;
}

export interface PrismaActorMobilityAuditRow {
  readonly id: string;
  readonly actorId: string;
  readonly actionType: string;
  readonly previousRank: string;
  readonly newRank: string;
  readonly departmentId: string;
  readonly actorLabelMasked: string;
  readonly performedByMasked: string;
  readonly reasonMasked: string;
  readonly createdAt: Date | string;
}

/**
 * Strips raw email addresses and phone numbers from any free-text string
 * before persisting to Prisma or returning API payloads (AEG-043-P).
 */
export function maskPiiText(value: string | undefined | null, fallback = ''): string {
  const raw = typeof value === 'string' ? value.trim() : '';
  if (!raw) return fallback;
  return raw
    .replace(EMAIL_PATTERN, AEG_043_P_TEXT_MASK)
    .replace(PHONE_PATTERN, AEG_043_P_TEXT_MASK);
}

/**
 * Builds a sanitized, AEG-043-P masked Prisma create payload for ActorMobilityAudit.
 */
export function buildActorMobilityAuditCreateInput(
  input: RawActorMobilityAuditInput,
): MaskedActorMobilityAuditCreateData {
  return {
    actorId: input.actorId.trim(),
    actionType: input.actionType,
    previousRank: input.previousRank,
    newRank: input.newRank,
    departmentId: input.departmentId.trim(),
    actorLabelMasked: maskPiiText(input.actorLabel, input.actorId.trim()),
    performedByMasked: maskPiiText(input.performedBy, 'SYSTEM_SOVEREIGN'),
    reasonMasked: maskPiiText(
      input.reason,
      `${input.actionType} ${input.previousRank} -> ${input.newRank}`,
    ),
  };
}

function normalizeActionKind(actionType: string): MobilityActionKind {
  if (actionType === 'DEMOTE_ACTOR') return 'DEMOTE_ACTOR';
  if (actionType === 'TRANSFER_ACTOR') return 'TRANSFER_ACTOR';
  return 'PROMOTE_ACTOR';
}

function normalizeRankTier(rank: string): RankTier {
  if (rank === 'DIRECTOR' || rank === 'MANAGER' || rank === 'AMGR' || rank === 'SUPERVISOR') {
    return rank;
  }
  return 'SUPERVISOR';
}

/**
 * Maps a persisted Prisma ActorMobilityAudit row to a MaskedMobilityAuditEntry DTO.
 */
export function mapPrismaAuditToMaskedEntry(
  row: PrismaActorMobilityAuditRow,
): MaskedMobilityAuditEntry {
  const timestamp =
    row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt);

  return {
    auditId: row.id,
    employeeId: row.actorId,
    action: normalizeActionKind(row.actionType),
    sourceTier: normalizeRankTier(row.previousRank),
    targetTier: normalizeRankTier(row.newRank),
    sourceObjectId: row.departmentId,
    targetObjectId: row.departmentId,
    performedBy: maskPiiText(row.performedByMasked, 'SYSTEM_SOVEREIGN'),
    timestamp,
    meta: {
      actorLabelMasked: maskPiiText(row.actorLabelMasked, row.actorId),
      reasonMasked: maskPiiText(row.reasonMasked, ''),
    },
  };
}
