/**
 * fleetSnapshotBuilder.fp.ts — Pure Canonical Snapshot & E.164 Deduplication Engine
 * AEG-042 (<350 lines) | AEG-043-P (Masked MSISDNs) | AEG-046 (Pure FP)
 *
 * Merges DB records, live engine states, .wwebjs_auth disk profiles, and
 * .wwebjs_auth_backups SHA-256 vault metadata into one deduplicated,
 * master-first sorted FleetSnapshotDTO with monotonic sequence IDs (seq).
 */

import {
  formatCanonicalSessionId,
  formatCanonicalSimId,
  isReservedSovereignMasterDigits,
  isReservedUnderReviewDigits,
  maskMsisdnAeg043p,
  parseCanonicalSimIndex,
} from './fleet/fleetCanonicalIndex.fp.js';
import { normalizePhoneToE164 } from './fleet/fleetDeduplicator.fp.js';
import {
  SOVEREIGN_MASTER_SIM_INDEX,
  UNDER_REVIEW_RESERVED_DIGITS,
} from './fleet/fleetRoles.constants.js';
import type { FleetSimApprovalStatus, FleetSimRoleTier } from './fleet/fleetRoles.types.js';

export type FleetSimStage =
  | 'READY'
  | 'CONNECTED'
  | 'AUTHENTICATED'
  | 'PAIRING'
  | 'SYNCING'
  | 'INITIALIZING'
  | 'RECOVERING'
  | 'NEEDS_PAIRING'
  | 'UNDER_REVIEW'
  | 'DISCONNECTED';

export interface VaultGenerationMeta {
  exists: boolean;
  sha256: string | null;
  createdAt: string | null;
}

export interface FleetSimVaultDTO {
  hasGolden: boolean;
  hasPrevious: boolean;
  hasLatest: boolean;
  generationCount: number;
  checksumValid: boolean;
  quarantined: boolean;
  quarantineReason: string | null;
  golden: VaultGenerationMeta;
  previous: VaultGenerationMeta;
  latest: VaultGenerationMeta;
}

export interface FleetSimSnapshotDTO {
  simIndex: number;
  simId: string;
  sessionId: string;
  maskedMsisdn: string;
  displayPhone: string;
  label: string;
  role: 'MASTER' | 'SECONDARY';
  tier: 'PRIMARY_MASTER' | 'SECONDARY_SIM';
  roleTier: FleetSimRoleTier;
  approvalStatus: FleetSimApprovalStatus;
  status: FleetSimStage;
  bootStage: string;
  heartbeatAgeSec: number | null;
  ramMb: number | null;
  uptimeSec: number | null;
  sentToday: number;
  dailyLimit: number;
  pacingMode: string;
  cooldownUntil: string | null;
  pairingCode: string | null;
  hasDiskProfile: boolean;
  hasSingletonLock: boolean;
  vault: FleetSimVaultDTO;
}

export interface FleetBootQueueDTO {
  active: boolean;
  currentSimId: string | null;
  completed: number;
  total: number;
}

export interface FleetSnapshotDTO {
  seq: number;
  generatedAt: string;
  totalSims: number;
  readyCount: number;
  pairingCount: number;
  disconnectedCount: number;
  bootQueue: FleetBootQueueDTO;
  master: FleetSimSnapshotDTO | null;
  secondaries: FleetSimSnapshotDTO[];
  sims: FleetSimSnapshotDTO[];
}

export interface RawFleetSimSource {
  simIndex?: number;
  simId?: string;
  sessionId?: string;
  phoneNumber?: string;
  phoneE164?: string;
  maskedMsisdn?: string;
  label?: string;
  role?: string;
  roleTier?: FleetSimRoleTier;
  approvalStatus?: FleetSimApprovalStatus;
  status?: string;
  bootStage?: string;
  heartbeatAgeSec?: number | null;
  ramMb?: number | null;
  uptimeSec?: number | null;
  sentToday?: number;
  dailyLimit?: number;
  pacingMode?: string;
  cooldownUntil?: string | null;
  pairingCode?: string | null;
  hasDiskProfile?: boolean;
  hasSingletonLock?: boolean;
  vault?: Partial<FleetSimVaultDTO>;
}

export interface BuildFleetSnapshotInput {
  seq: number;
  generatedAt?: string;
  sources: readonly RawFleetSimSource[];
  bootQueue?: Partial<FleetBootQueueDTO>;
}

interface InternalSnapshotCandidate {
  explicitSimIndex: number | null;
  dto: FleetSimSnapshotDTO;
}

const STAGE_PRIORITY: Record<string, number> = {
  READY: 9,
  CONNECTED: 8,
  AUTHENTICATED: 7,
  SYNCING: 6,
  PAIRING: 5,
  RECOVERING: 4,
  INITIALIZING: 3,
  NEEDS_PAIRING: 2,
  UNDER_REVIEW: 1,
  DISCONNECTED: 0,
};

function normalizeStage(raw?: string): FleetSimStage {
  const upper = String(raw ?? 'DISCONNECTED').trim().toUpperCase();
  if (upper in STAGE_PRIORITY) return upper as FleetSimStage;
  return 'DISCONNECTED';
}

function isMasterSource(src: RawFleetSimSource, digits: string): boolean {
  const parsedIdx = parseCanonicalSimIndex(src.simIndex ?? src.simId ?? src.sessionId);
  return (
    parsedIdx === SOVEREIGN_MASTER_SIM_INDEX ||
    src.sessionId === 'session-master' ||
    src.role === 'MASTER' ||
    src.roleTier === 'SOVEREIGN_MASTER' ||
    isReservedSovereignMasterDigits(digits)
  );
}

function isUnderReviewSource(src: RawFleetSimSource, digits: string, stage: FleetSimStage): boolean {
  if (stage === 'UNDER_REVIEW' || src.approvalStatus === 'UNDER_REVIEW') return true;
  if (isReservedUnderReviewDigits(digits)) return true;
  const maskedDigits = String(src.maskedMsisdn ?? '').replace(/\D/g, '');
  return Boolean(
    maskedDigits &&
      UNDER_REVIEW_RESERVED_DIGITS.some((reserved) => reserved.endsWith(maskedDigits)),
  );
}

function defaultVault(): FleetSimVaultDTO {
  const emptyGen: VaultGenerationMeta = { exists: false, sha256: null, createdAt: null };
  return {
    hasGolden: false,
    hasPrevious: false,
    hasLatest: false,
    generationCount: 0,
    checksumValid: false,
    quarantined: false,
    quarantineReason: null,
    golden: { ...emptyGen },
    previous: { ...emptyGen },
    latest: { ...emptyGen },
  };
}

function mergeVault(a: FleetSimVaultDTO, b?: Partial<FleetSimVaultDTO>): FleetSimVaultDTO {
  if (!b) return a;
  const hasGolden = Boolean(b.hasGolden ?? a.hasGolden);
  const hasPrevious = Boolean(b.hasPrevious ?? a.hasPrevious);
  const hasLatest = Boolean(b.hasLatest ?? a.hasLatest);
  const generationCount = [hasGolden, hasPrevious, hasLatest].filter(Boolean).length;
  return {
    hasGolden,
    hasPrevious,
    hasLatest,
    generationCount,
    checksumValid: Boolean(b.checksumValid ?? a.checksumValid),
    quarantined: Boolean(b.quarantined ?? a.quarantined),
    quarantineReason: b.quarantineReason ?? a.quarantineReason,
    golden: b.golden ?? a.golden,
    previous: b.previous ?? a.previous,
    latest: b.latest ?? a.latest,
  };
}

function resolveExplicitCanonicalSimIndex(src: RawFleetSimSource): number | null {
  if (typeof src.simIndex === 'number' && Number.isInteger(src.simIndex) && src.simIndex >= 0) {
    return src.simIndex;
  }
  const candidateId = src.simId ?? src.sessionId;
  if (
    typeof candidateId === 'string' &&
    (/^(?:session-)?sim-(0|[1-9]\d*)$/.test(candidateId.trim()))
  ) {
    return parseCanonicalSimIndex(candidateId);
  }
  return null;
}

/**
 * Purely merges, deduplicates by canonical E.164/simIndex, masks MSISDNs (AEG-043-P),
 * assigns canonical `sim-0..N` IDs, and sorts master-first.
 */
export function buildFleetSnapshot(input: BuildFleetSnapshotInput): FleetSnapshotDTO {
  const byKey = new Map<string, InternalSnapshotCandidate>();

  for (const src of input.sources) {
    const rawPhone = src.phoneE164 || src.phoneNumber || '';
    const phoneE164 = rawPhone
      ? normalizePhoneToE164(rawPhone)
      : src.simId && /\d{7,15}/.test(src.simId)
        ? normalizePhoneToE164(src.simId)
        : '';
    const digits = phoneE164.replace(/\D/g, '');
    const explicitSimIndex = resolveExplicitCanonicalSimIndex(src);
    const dedupKey = phoneE164 || (explicitSimIndex !== null ? `sim-${explicitSimIndex}` : '');
    if (!dedupKey) continue;

    const master = isMasterSource(src, digits);
    const rawStatus = normalizeStage(src.status);
    const underReview = isUnderReviewSource(src, digits, rawStatus);
    const status: FleetSimStage = underReview ? 'UNDER_REVIEW' : rawStatus;
    const maskedMsisdn = maskMsisdnAeg043p(src.maskedMsisdn || digits || src.simId || '');
    const roleTier: FleetSimRoleTier = master
      ? 'SOVEREIGN_MASTER'
      : src.roleTier && src.roleTier !== 'SOVEREIGN_MASTER'
        ? src.roleTier
        : 'HUNTER';
    const approvalStatus: FleetSimApprovalStatus = underReview
      ? 'UNDER_REVIEW'
      : master
        ? 'APPROVED'
        : src.approvalStatus ?? 'PENDING';

    const resolvedIndex = master ? SOVEREIGN_MASTER_SIM_INDEX : explicitSimIndex;
    const provisionalIndex = resolvedIndex ?? 0;
    const candidate: InternalSnapshotCandidate = {
      explicitSimIndex: resolvedIndex,
      dto: {
        simIndex: provisionalIndex,
        simId: formatCanonicalSimId(provisionalIndex),
        sessionId: formatCanonicalSessionId(provisionalIndex),
        maskedMsisdn,
        displayPhone: maskedMsisdn,
        label: src.label || (master ? 'Primary Master' : `SIM ${maskedMsisdn}`),
        role: master ? 'MASTER' : 'SECONDARY',
        tier: master ? 'PRIMARY_MASTER' : 'SECONDARY_SIM',
        roleTier,
        approvalStatus,
        status,
        bootStage: src.bootStage || status,
        heartbeatAgeSec: src.heartbeatAgeSec ?? null,
        ramMb: src.ramMb ?? null,
        uptimeSec: src.uptimeSec ?? null,
        sentToday: src.sentToday ?? 0,
        dailyLimit: src.dailyLimit ?? 40,
        pacingMode: src.pacingMode ?? 'STANDARD',
        cooldownUntil: src.cooldownUntil ?? null,
        pairingCode: src.pairingCode ?? null,
        hasDiskProfile: Boolean(src.hasDiskProfile),
        hasSingletonLock: Boolean(src.hasSingletonLock),
        vault: mergeVault(defaultVault(), src.vault),
      },
    };

    const existing = byKey.get(dedupKey);
    if (!existing) {
      byKey.set(dedupKey, candidate);
      continue;
    }

    const existingScore = STAGE_PRIORITY[existing.dto.status] ?? 0;
    const candidateScore = STAGE_PRIORITY[candidate.dto.status] ?? 0;
    const winner = candidateScore > existingScore ? candidate : existing;
    const loser = candidateScore > existingScore ? existing : candidate;
    const isMergedMaster =
      winner.dto.role === 'MASTER' || loser.dto.role === 'MASTER';
    const mergedExplicitIndex = isMergedMaster
      ? SOVEREIGN_MASTER_SIM_INDEX
      : winner.explicitSimIndex ?? loser.explicitSimIndex;

    byKey.set(dedupKey, {
      explicitSimIndex: mergedExplicitIndex,
      dto: {
        ...winner.dto,
        role: isMergedMaster ? 'MASTER' : 'SECONDARY',
        tier: isMergedMaster ? 'PRIMARY_MASTER' : 'SECONDARY_SIM',
        roleTier: isMergedMaster ? 'SOVEREIGN_MASTER' : winner.dto.roleTier,
        approvalStatus:
          winner.dto.approvalStatus === 'UNDER_REVIEW' ||
          loser.dto.approvalStatus === 'UNDER_REVIEW'
            ? 'UNDER_REVIEW'
            : winner.dto.approvalStatus,
        pairingCode: winner.dto.pairingCode ?? loser.dto.pairingCode,
        hasDiskProfile: winner.dto.hasDiskProfile || loser.dto.hasDiskProfile,
        hasSingletonLock: winner.dto.hasSingletonLock || loser.dto.hasSingletonLock,
        vault: mergeVault(loser.dto.vault, winner.dto.vault),
      },
    });
  }

  const sortedCandidates = Array.from(byKey.values()).sort((a, b) => {
    if (a.dto.role !== b.dto.role) return a.dto.role === 'MASTER' ? -1 : 1;
    if (a.explicitSimIndex !== null && b.explicitSimIndex !== null) {
      return a.explicitSimIndex - b.explicitSimIndex;
    }
    if (a.explicitSimIndex !== null) return -1;
    if (b.explicitSimIndex !== null) return 1;
    const scoreDiff = (STAGE_PRIORITY[b.dto.status] ?? 0) - (STAGE_PRIORITY[a.dto.status] ?? 0);
    if (scoreDiff !== 0) return scoreDiff;
    return a.dto.maskedMsisdn.localeCompare(b.dto.maskedMsisdn);
  });

  const usedIndices = new Set<number>(
    sortedCandidates
      .map((c) => c.explicitSimIndex)
      .filter((idx): idx is number => idx !== null && idx >= 0),
  );
  let nextAutoIndex = 1;
  const sims: FleetSimSnapshotDTO[] = sortedCandidates.map((entry) => {
    let simIndex = entry.explicitSimIndex;
    if (simIndex === null) {
      if (entry.dto.role === 'MASTER') {
        simIndex = SOVEREIGN_MASTER_SIM_INDEX;
      } else {
        while (usedIndices.has(nextAutoIndex)) {
          nextAutoIndex += 1;
        }
        simIndex = nextAutoIndex;
        usedIndices.add(simIndex);
        nextAutoIndex += 1;
      }
    }
    return {
      ...entry.dto,
      simIndex,
      simId: formatCanonicalSimId(simIndex),
      sessionId: formatCanonicalSessionId(simIndex),
    };
  });

  const master = sims.find((s) => s.role === 'MASTER') ?? null;
  const secondaries = sims.filter((s) => s.role !== 'MASTER');

  return {
    seq: input.seq,
    generatedAt: input.generatedAt ?? new Date().toISOString(),
    totalSims: sims.length,
    readyCount: sims.filter((s) => s.status === 'READY' || s.status === 'CONNECTED').length,
    pairingCount: sims.filter((s) => s.status === 'PAIRING' || s.status === 'NEEDS_PAIRING').length,
    disconnectedCount: sims.filter((s) => s.status === 'DISCONNECTED').length,
    bootQueue: {
      active: Boolean(input.bootQueue?.active),
      currentSimId: input.bootQueue?.currentSimId ?? null,
      completed: input.bootQueue?.completed ?? 0,
      total: input.bootQueue?.total ?? sims.length,
    },
    master,
    secondaries,
    sims,
  };
}
