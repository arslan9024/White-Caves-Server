/**
 * fleetSnapshotBuilder.fp.ts — Pure Canonical Snapshot & E.164 Deduplication Engine
 * AEG-042 (<350 lines) | AEG-046 (Pure FP)
 *
 * Merges DB records, live engine states, .wwebjs_auth disk profiles, and
 * .wwebjs_auth_backups SHA-256 vault metadata into one deduplicated,
 * master-first sorted FleetSnapshotDTO with monotonic sequence IDs (seq).
 */

import { normalizePhoneToE164 } from './fleet/fleetDeduplicator.fp.js';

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
  simId: string;
  sessionId: string;
  phoneE164: string;
  displayPhone: string;
  label: string;
  role: 'MASTER' | 'SECONDARY';
  tier: 'PRIMARY_MASTER' | 'SECONDARY_SIM';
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
  simId?: string;
  sessionId?: string;
  phoneNumber?: string;
  phoneE164?: string;
  label?: string;
  role?: string;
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

const MASTER_PHONE_DIGITS = '971505760056';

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

function isMasterSource(src: RawFleetSimSource, phoneE164: string): boolean {
  const digits = phoneE164.replace(/\D/g, '');
  return (
    src.sessionId === 'session-master' ||
    src.role === 'MASTER' ||
    digits === MASTER_PHONE_DIGITS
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

/**
 * Purely merges, deduplicates by canonical E.164, and sorts master-first.
 */
export function buildFleetSnapshot(input: BuildFleetSnapshotInput): FleetSnapshotDTO {
  const byE164 = new Map<string, FleetSimSnapshotDTO>();

  for (const src of input.sources) {
    const rawPhone = src.phoneE164 || src.phoneNumber || src.simId || '';
    const phoneE164 = normalizePhoneToE164(rawPhone);
    if (!phoneE164) continue;

    const digits = phoneE164.replace(/\D/g, '');
    const master = isMasterSource(src, phoneE164);
    const status = normalizeStage(src.status);
    const sessionId = src.sessionId || (master ? 'session-master' : `session-${digits}`);
    const candidate: FleetSimSnapshotDTO = {
      simId: src.simId || phoneE164,
      sessionId,
      phoneE164,
      displayPhone: phoneE164,
      label: src.label || (master ? 'Primary Master' : `SIM ${digits.slice(-4)}`),
      role: master ? 'MASTER' : 'SECONDARY',
      tier: master ? 'PRIMARY_MASTER' : 'SECONDARY_SIM',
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
    };

    const existing = byE164.get(phoneE164);
    if (!existing) {
      byE164.set(phoneE164, candidate);
      continue;
    }

    const existingScore = STAGE_PRIORITY[existing.status] ?? 0;
    const candidateScore = STAGE_PRIORITY[candidate.status] ?? 0;
    const winner = candidateScore > existingScore ? candidate : existing;
    const loser = candidateScore > existingScore ? existing : candidate;

    byE164.set(phoneE164, {
      ...winner,
      role: winner.role === 'MASTER' || loser.role === 'MASTER' ? 'MASTER' : 'SECONDARY',
      tier: winner.tier === 'PRIMARY_MASTER' || loser.tier === 'PRIMARY_MASTER' ? 'PRIMARY_MASTER' : 'SECONDARY_SIM',
      pairingCode: winner.pairingCode ?? loser.pairingCode,
      hasDiskProfile: winner.hasDiskProfile || loser.hasDiskProfile,
      hasSingletonLock: winner.hasSingletonLock || loser.hasSingletonLock,
      vault: mergeVault(loser.vault, winner.vault),
    });
  }

  const sims = Array.from(byE164.values()).sort((a, b) => {
    if (a.role !== b.role) return a.role === 'MASTER' ? -1 : 1;
    const scoreDiff = (STAGE_PRIORITY[b.status] ?? 0) - (STAGE_PRIORITY[a.status] ?? 0);
    if (scoreDiff !== 0) return scoreDiff;
    return a.phoneE164.localeCompare(b.phoneE164);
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
