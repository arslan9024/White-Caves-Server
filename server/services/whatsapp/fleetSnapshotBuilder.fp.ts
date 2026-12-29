/**
 * fleetSnapshotBuilder.fp.ts — Pure Canonical Snapshot & E.164 Deduplication Engine
 * AEG-042 (<350 lines) | AEG-043-P (Masked MSISDNs) | AEG-046 (Pure FP)
 *
 * Merges DB records, live engine states, .wwebjs_auth/session-<phoneDigits> disk profiles, and
 * .wwebjs_auth_backups/<phoneDigits>.tar.gz + .sha256 vault metadata into one deduplicated,
 * master-first sorted FleetSnapshotDTO with monotonic sequence IDs (seq) and dynamic findIndex(phoneDigits).
 */

import {
  formatPhoneSessionId,
  isReservedUnderReviewDigits,
  isSovereignMasterPhone,
  isValidPhoneDigits,
  maskMsisdnAeg043p,
  normalizePhoneDigits,
  resolveSimSlotIndex,
} from './fleet/fleetCanonicalIndex.fp.js';
import { normalizePhoneToE164 } from './fleet/fleetDeduplicator.fp.js';
import { UNDER_REVIEW_RESERVED_DIGITS } from './fleet/fleetRoles.constants.js';
import type { FleetSimApprovalStatus, FleetSimRoleTier } from './fleet/fleetRoles.types.js';
import { FLEET_MASTER_PHONE_DIGITS, FLEET_MASTER_SESSION_ID } from './fleet.constants.js';

export type FleetSimStage =
  | 'READY' | 'CONNECTED' | 'AUTHENTICATED' | 'PAIRING' | 'SYNCING'
  | 'INITIALIZING' | 'RECOVERING' | 'NEEDS_PAIRING' | 'RATE_LIMITED'
  | 'UNDER_REVIEW' | 'OFFLINE' | 'DISCONNECTED';

export interface VaultGenerationMeta { exists: boolean; sha256: string | null; createdAt: string | null; }

export interface FleetSimVaultDTO {
  hasGolden: boolean; hasPrevious: boolean; hasLatest: boolean; generationCount: number;
  checksumValid: boolean; quarantined: boolean; quarantineReason: string | null;
  golden: VaultGenerationMeta; previous: VaultGenerationMeta; latest: VaultGenerationMeta;
}

export interface FleetSimSnapshotDTO {
  slotIndex: number; phoneDigits: string; sessionId: string; maskedMsisdn: string; displayPhone: string;
  label: string; role: 'MASTER' | 'SECONDARY'; tier: 'PRIMARY_MASTER' | 'SECONDARY_SIM';
  roleTier: FleetSimRoleTier; approvalStatus: FleetSimApprovalStatus; status: FleetSimStage;
  bootStage: string; heartbeatAgeSec: number | null; ramMb: number | null; uptimeSec: number | null;
  sentToday: number; dailyLimit: number; pacingMode: string; cooldownUntil: string | null;
  retryAfterSeconds?: number; cooldownUntilMs?: number;
  pairingCode: string | null; hasDiskProfile: boolean; hasSingletonLock: boolean; vault: FleetSimVaultDTO;
}

export interface FleetBootQueueDTO {
  active: boolean; currentPhoneDigits: string | null; completed: number; total: number;
}

export interface FleetSnapshotDTO {
  seq: number; generatedAt: string; totalSims: number; readyCount: number;
  pairingCount: number; disconnectedCount: number; bootQueue: FleetBootQueueDTO;
  master: FleetSimSnapshotDTO | null; secondaries: FleetSimSnapshotDTO[]; sims: FleetSimSnapshotDTO[];
}

export interface RawFleetSimSource {
  phoneDigits?: string; sessionId?: string; phoneNumber?: string; phoneE164?: string;
  maskedMsisdn?: string; label?: string; role?: string; roleTier?: FleetSimRoleTier;
  approvalStatus?: FleetSimApprovalStatus; status?: string; bootStage?: string;
  heartbeatAgeSec?: number | null; ramMb?: number | null; uptimeSec?: number | null;
  sentToday?: number; dailyLimit?: number; pacingMode?: string; cooldownUntil?: string | null;
  retryAfterSeconds?: number; cooldownUntilMs?: number;
  pairingCode?: string | null; hasDiskProfile?: boolean; hasSingletonLock?: boolean;
  vault?: Partial<FleetSimVaultDTO>;
}

export interface BuildFleetSnapshotInput {
  seq: number; generatedAt?: string; sources: readonly RawFleetSimSource[]; bootQueue?: Partial<FleetBootQueueDTO>;
}

type InternalSnapshotCandidate = Omit<FleetSimSnapshotDTO, 'slotIndex'>;

const STAGE_PRIORITY: Record<string, number> = {
  READY: 10, CONNECTED: 9, AUTHENTICATED: 8, SYNCING: 7, PAIRING: 6,
  RECOVERING: 5, INITIALIZING: 4, NEEDS_PAIRING: 3, RATE_LIMITED: 2,
  UNDER_REVIEW: 1, OFFLINE: 0, DISCONNECTED: 0,
};

function normalizeStage(raw?: string): FleetSimStage {
  const upper = String(raw ?? 'DISCONNECTED').trim().toUpperCase();
  if (upper === 'COOLDOWN') return 'RATE_LIMITED';
  return upper in STAGE_PRIORITY ? (upper as FleetSimStage) : 'DISCONNECTED';
}

function resolveCooldownTelemetry(
  src: RawFleetSimSource,
  status: FleetSimStage,
  nowMs: number,
): { cooldownUntil: string | null; retryAfterSeconds?: number; cooldownUntilMs?: number } {
  const parsedIsoMs = src.cooldownUntil ? Date.parse(src.cooldownUntil) : Number.NaN;
  const hasValidRetry = typeof src.retryAfterSeconds === 'number' && Number.isFinite(src.retryAfterSeconds) && src.retryAfterSeconds >= 0;
  const cooldownUntilMs =
    typeof src.cooldownUntilMs === 'number' && Number.isFinite(src.cooldownUntilMs)
      ? src.cooldownUntilMs
      : Number.isFinite(parsedIsoMs)
        ? parsedIsoMs
        : hasValidRetry
          ? nowMs + Math.ceil(src.retryAfterSeconds!) * 1000
          : undefined;
  const retryAfterSeconds = hasValidRetry
    ? Math.ceil(src.retryAfterSeconds!)
    : cooldownUntilMs !== undefined
      ? Math.max(0, Math.ceil((cooldownUntilMs - nowMs) / 1000))
      : undefined;

  const isRateLimited = status === 'RATE_LIMITED' || (cooldownUntilMs !== undefined && cooldownUntilMs > nowMs) || (retryAfterSeconds !== undefined && retryAfterSeconds > 0);
  if (!isRateLimited) {
    return { cooldownUntil: src.cooldownUntil ?? null };
  }
  return {
    cooldownUntil: src.cooldownUntil ?? (cooldownUntilMs !== undefined ? new Date(cooldownUntilMs).toISOString() : null),
    ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}),
    ...(cooldownUntilMs !== undefined ? { cooldownUntilMs } : {}),
  };
}

function isMasterSource(src: RawFleetSimSource, digits: string): boolean {
  return (
    src.sessionId === FLEET_MASTER_SESSION_ID ||
    src.role === 'MASTER' ||
    src.roleTier === 'SOVEREIGN_MASTER' ||
    isSovereignMasterPhone(digits)
  );
}

function isUnderReviewSource(src: RawFleetSimSource, digits: string, stage: FleetSimStage): boolean {
  if (stage === 'UNDER_REVIEW' || src.approvalStatus === 'UNDER_REVIEW') return true;
  if (isReservedUnderReviewDigits(digits)) return true;
  const maskedDigits = String(src.maskedMsisdn ?? '').replace(/\D/g, '');
  return Boolean(maskedDigits && UNDER_REVIEW_RESERVED_DIGITS.some((r) => r.endsWith(maskedDigits)));
}

function defaultVault(): FleetSimVaultDTO {
  const emptyGen: VaultGenerationMeta = { exists: false, sha256: null, createdAt: null };
  return {
    hasGolden: false, hasPrevious: false, hasLatest: false, generationCount: 0,
    checksumValid: false, quarantined: false, quarantineReason: null,
    golden: { ...emptyGen }, previous: { ...emptyGen }, latest: { ...emptyGen },
  };
}

function mergeVault(a: FleetSimVaultDTO, b?: Partial<FleetSimVaultDTO>): FleetSimVaultDTO {
  if (!b) return a;
  const hasGolden = Boolean(b.hasGolden ?? a.hasGolden);
  const hasPrevious = Boolean(b.hasPrevious ?? a.hasPrevious);
  const hasLatest = Boolean(b.hasLatest ?? a.hasLatest);
  return {
    hasGolden, hasPrevious, hasLatest,
    generationCount: [hasGolden, hasPrevious, hasLatest].filter(Boolean).length,
    checksumValid: Boolean(b.checksumValid ?? a.checksumValid),
    quarantined: Boolean(b.quarantined ?? a.quarantined),
    quarantineReason: b.quarantineReason ?? a.quarantineReason,
    golden: b.golden ?? a.golden, previous: b.previous ?? a.previous, latest: b.latest ?? a.latest,
  };
}

function resolveCandidatePhoneDigits(src: RawFleetSimSource): string | null {
  const candidates = [src.phoneDigits, src.phoneE164, src.phoneNumber, src.sessionId];
  for (const raw of candidates) {
    if (!raw) continue;
    const canonical = normalizePhoneDigits(raw);
    if (canonical && isValidPhoneDigits(canonical)) return canonical;
    const e164 = normalizePhoneToE164(raw);
    const digits = e164.replace(/\D/g, '');
    if (isValidPhoneDigits(digits)) return digits;
  }
  if (src.role === 'MASTER' || src.roleTier === 'SOVEREIGN_MASTER') {
    return FLEET_MASTER_PHONE_DIGITS;
  }
  return null;
}

function toCandidate(src: RawFleetSimSource, nowMs: number): InternalSnapshotCandidate | null {
  const phoneDigits = resolveCandidatePhoneDigits(src);
  if (!phoneDigits) return null;

  const master = isMasterSource(src, phoneDigits);
  const rawStatus = normalizeStage(src.status);
  const underReview = isUnderReviewSource(src, phoneDigits, rawStatus);
  const status: FleetSimStage = underReview ? 'UNDER_REVIEW' : rawStatus;
  const maskedMsisdn = maskMsisdnAeg043p(src.maskedMsisdn || phoneDigits);
  const roleTier: FleetSimRoleTier = master
    ? 'SOVEREIGN_MASTER'
    : src.roleTier && src.roleTier !== 'SOVEREIGN_MASTER' ? src.roleTier : 'HUNTER';
  const approvalStatus: FleetSimApprovalStatus = underReview
    ? 'UNDER_REVIEW'
    : master ? 'APPROVED' : src.approvalStatus ?? 'PENDING';
  const cooldown = resolveCooldownTelemetry(src, status, nowMs);

  return {
    phoneDigits,
    sessionId: formatPhoneSessionId(phoneDigits),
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
    ...cooldown,
    pairingCode: src.pairingCode ?? null,
    hasDiskProfile: Boolean(src.hasDiskProfile),
    hasSingletonLock: Boolean(src.hasSingletonLock),
    vault: mergeVault(defaultVault(), src.vault),
  };
}

function mergeCandidates(existing: InternalSnapshotCandidate, candidate: InternalSnapshotCandidate): InternalSnapshotCandidate {
  const existingScore = STAGE_PRIORITY[existing.status] ?? 0;
  const candidateScore = STAGE_PRIORITY[candidate.status] ?? 0;
  const winner = candidateScore > existingScore ? candidate : existing;
  const loser = candidateScore > existingScore ? existing : candidate;
  const isMergedMaster = winner.role === 'MASTER' || loser.role === 'MASTER';
  return {
    ...winner,
    role: isMergedMaster ? 'MASTER' : 'SECONDARY',
    tier: isMergedMaster ? 'PRIMARY_MASTER' : 'SECONDARY_SIM',
    roleTier: isMergedMaster ? 'SOVEREIGN_MASTER' : winner.roleTier,
    approvalStatus:
      winner.approvalStatus === 'UNDER_REVIEW' || loser.approvalStatus === 'UNDER_REVIEW'
        ? 'UNDER_REVIEW' : winner.approvalStatus,
    pairingCode: winner.pairingCode ?? loser.pairingCode,
    hasDiskProfile: winner.hasDiskProfile || loser.hasDiskProfile,
    hasSingletonLock: winner.hasSingletonLock || loser.hasSingletonLock,
    vault: mergeVault(loser.vault, winner.vault),
  };
}

/**
 * Purely merges, deduplicates by canonical `phoneDigits`, masks MSISDNs (AEG-043-P),
 * sorts master-first then ascending `phoneDigits`, and computes `slotIndex` via `findIndex(phoneDigits)`.
 */
export function buildFleetSnapshot(input: BuildFleetSnapshotInput): FleetSnapshotDTO {
  const nowMs = input.generatedAt ? Date.parse(input.generatedAt) || Date.now() : Date.now();
  const byKey = new Map<string, InternalSnapshotCandidate>();
  for (const src of input.sources) {
    const built = toCandidate(src, nowMs);
    if (!built) continue;
    const existing = byKey.get(built.phoneDigits);
    byKey.set(built.phoneDigits, existing ? mergeCandidates(existing, built) : built);
  }

  const sorted = Array.from(byKey.values()).sort((a, b) => {
    if (a.role !== b.role) return a.role === 'MASTER' ? -1 : 1;
    return a.phoneDigits.localeCompare(b.phoneDigits);
  });

  const sims: FleetSimSnapshotDTO[] = sorted.map((entry) => ({
    ...entry,
    slotIndex: resolveSimSlotIndex(sorted, entry.phoneDigits),
  }));

  return {
    seq: input.seq,
    generatedAt: input.generatedAt ?? new Date(Date.now()).toISOString(),
    totalSims: sims.length,
    readyCount: sims.filter((s) => s.status === 'READY' || s.status === 'CONNECTED').length,
    pairingCount: sims.filter((s) => s.status === 'PAIRING' || s.status === 'NEEDS_PAIRING').length,
    disconnectedCount: sims.filter((s) => s.status === 'DISCONNECTED' || s.status === 'OFFLINE').length,
    bootQueue: {
      active: Boolean(input.bootQueue?.active),
      currentPhoneDigits: input.bootQueue?.currentPhoneDigits ?? null,
      completed: input.bootQueue?.completed ?? 0,
      total: input.bootQueue?.total ?? sims.length,
    },
    master: sims.find((s) => s.role === 'MASTER') ?? null,
    secondaries: sims.filter((s) => s.role !== 'MASTER'),
    sims,
  };
}
