/**
 * sanctumNidMesh.fp.ts — Pure Functional Sanctum NID Mesh Primitives (AEG-046)
 *
 * Implements:
 *   1. Hebbian synaptic weights clamped 0.10–1.00 (reinforce on success, decay on failure).
 *   2. Single-owner pheromone thread locks (one agent owns a conversation thread; lock TTL)
 *      with a mandatory 30-minute Human-Takeover Repellent whenever MD Arslan Malik replies manually.
 *   3. Homeostasis GREEN / AMBER / RED computed per department (12 departments) and per AEGIS codebase hotspot.
 *
 * Zero I/O, zero side effects, deterministic outputs.
 */

import { computeHomeostasisState, type HomeostasisMetrics, type MetabolicMode } from './nidSignals.fp.js';

export type HomeostasisBand = 'GREEN' | 'AMBER' | 'RED';

export const HEBBIAN_MIN_WEIGHT = 0.1;
export const HEBBIAN_MAX_WEIGHT = 1.0;
export const DEFAULT_THREAD_LOCK_TTL_MS = 15 * 60 * 1000; // 15 minutes
export const MD_HUMAN_TAKEOVER_REPELLENT_MS = 30 * 60 * 1000; // Mandatory 30-minute MD manual takeover repellent
export const MD_SOVEREIGN_ACTOR_ID = 'md-arslan-malik';

export const SANCTUM_12_DEPARTMENT_CODES = [
  'sales',
  'offplan',
  'commercial',
  'leasing',
  'asset_mgmt',
  'finance',
  'marketing',
  'comms',
  'executive',
  'compliance',
  'conveyancing',
  'intelligence',
] as const;

export type SanctumDepartmentCode = (typeof SANCTUM_12_DEPARTMENT_CODES)[number];

export interface HebbianSynapseUpdateInput {
  readonly currentWeight: number;
  readonly outcome: 'SUCCESS' | 'FAILURE';
  readonly reinforcementStep?: number;
  readonly decayFactor?: number;
}

export interface PheromoneThreadLock {
  readonly threadId: string;
  readonly ownerAgentId: string | null;
  readonly lockExpiresAtMs: number;
  readonly humanTakeoverBy: string | null;
  readonly humanRepellentUntilMs: number;
  readonly updatedAtMs: number;
}

export interface ThreadDispatchCheckResult {
  readonly allowed: boolean;
  readonly ownerAgentId: string | null;
  readonly repelledByHumanTakeover: boolean;
  readonly remainingRepellentMs: number;
  readonly reason: 'OK' | 'HUMAN_TAKEOVER_REPELLENT_30M' | 'LOCKED_BY_OTHER_AGENT';
}

export interface DepartmentHealthInput {
  readonly departmentCode: SanctumDepartmentCode;
  readonly apiErrorRate: number;
  readonly tokenBurnRatio: number;
  readonly slaRatio?: number; // currentSla / targetSla (<= 1.0 nominal)
  readonly whatsappSocketsHealthy?: boolean;
  readonly nowMs?: number;
}

export interface DepartmentHomeostasisSnapshot {
  readonly departmentCode: SanctumDepartmentCode;
  readonly band: HomeostasisBand;
  readonly metabolicMode: MetabolicMode;
  readonly throttleFactor: number;
  readonly reasons: string[];
}

export interface CodebaseHotspotInput {
  readonly hotspotPath: string;
  readonly lineCount: number;
  readonly lineLimit?: number;
  readonly tsErrorCount: number;
  readonly recentFailureRate?: number; // 0..1
}

export interface CodebaseHotspotHomeostasis {
  readonly hotspotPath: string;
  readonly band: HomeostasisBand;
  readonly lineUtilizationRatio: number;
  readonly tsErrorCount: number;
  readonly reasons: string[];
}

export function clampHebbianSynapse(weight: number): number {
  const clamped = Math.max(HEBBIAN_MIN_WEIGHT, Math.min(HEBBIAN_MAX_WEIGHT, weight));
  return Number(clamped.toFixed(3));
}

/**
 * Reinforces synaptic weight on conversion/success or decays on failure,
 * strictly clamped to [0.10, 1.00].
 */
export function updateHebbianSynapse(input: HebbianSynapseUpdateInput): number {
  const base = clampHebbianSynapse(input.currentWeight);
  if (input.outcome === 'SUCCESS') {
    const step = input.reinforcementStep ?? 0.08;
    // Soft-saturating Hebbian LTP step toward 1.00
    const delta = Math.max(0.015, step * (1.05 - base * 0.5));
    return clampHebbianSynapse(base + delta);
  }
  const decay = input.decayFactor ?? 0.88;
  return clampHebbianSynapse(base * decay - 0.02);
}

export function mapMetabolicModeToBand(mode: MetabolicMode): HomeostasisBand {
  if (mode === 'RED_PROTECTIVE') return 'RED';
  if (mode === 'AMBER_CONSERVE') return 'AMBER';
  return 'GREEN';
}

/**
 * Acquires or refreshes a single-owner pheromone thread lock when unowned, expired,
 * or already owned by the requesting agent — blocked if MD human takeover repellent is active
 * or another agent holds a live lock.
 */
export function acquirePheromoneThreadLock(
  existing: PheromoneThreadLock | undefined,
  threadId: string,
  candidateAgentId: string,
  nowMs: number,
  ttlMs: number = DEFAULT_THREAD_LOCK_TTL_MS,
): { acquired: boolean; lock: PheromoneThreadLock; reason: ThreadDispatchCheckResult['reason'] } {
  if (existing && existing.humanRepellentUntilMs > nowMs) {
    return {
      acquired: false,
      lock: existing,
      reason: 'HUMAN_TAKEOVER_REPELLENT_30M',
    };
  }

  if (
    existing &&
    existing.ownerAgentId &&
    existing.ownerAgentId !== candidateAgentId &&
    existing.lockExpiresAtMs > nowMs
  ) {
    return {
      acquired: false,
      lock: existing,
      reason: 'LOCKED_BY_OTHER_AGENT',
    };
  }

  const nextLock: PheromoneThreadLock = {
    threadId,
    ownerAgentId: candidateAgentId,
    lockExpiresAtMs: nowMs + Math.max(1_000, ttlMs),
    humanTakeoverBy: null,
    humanRepellentUntilMs: 0,
    updatedAtMs: nowMs,
  };

  return {
    acquired: true,
    lock: nextLock,
    reason: 'OK',
  };
}

/**
 * Applies a mandatory 30-minute Human-Takeover Repellent when MD Arslan Malik
 * replies manually, immediately clearing AI thread ownership and suppressing AI sends.
 */
export function applyHumanTakeoverRepellent(
  threadId: string,
  nowMs: number,
  actorId: string = MD_SOVEREIGN_ACTOR_ID,
  repellentMs: number = MD_HUMAN_TAKEOVER_REPELLENT_MS,
): PheromoneThreadLock {
  const effectiveDuration = Math.max(MD_HUMAN_TAKEOVER_REPELLENT_MS, repellentMs);
  return {
    threadId,
    ownerAgentId: null,
    lockExpiresAtMs: 0,
    humanTakeoverBy: actorId || MD_SOVEREIGN_ACTOR_ID,
    humanRepellentUntilMs: nowMs + effectiveDuration,
    updatedAtMs: nowMs,
  };
}

/**
 * Evaluates whether `agentId` is allowed to send on `threadId` at `nowMs`.
 */
export function canAgentDispatchOnThread(
  lock: PheromoneThreadLock | undefined,
  agentId: string,
  nowMs: number,
): ThreadDispatchCheckResult {
  if (!lock) {
    return {
      allowed: true,
      ownerAgentId: null,
      repelledByHumanTakeover: false,
      remainingRepellentMs: 0,
      reason: 'OK',
    };
  }

  if (lock.humanRepellentUntilMs > nowMs) {
    return {
      allowed: false,
      ownerAgentId: null,
      repelledByHumanTakeover: true,
      remainingRepellentMs: lock.humanRepellentUntilMs - nowMs,
      reason: 'HUMAN_TAKEOVER_REPELLENT_30M',
    };
  }

  if (lock.ownerAgentId && lock.ownerAgentId !== agentId && lock.lockExpiresAtMs > nowMs) {
    return {
      allowed: false,
      ownerAgentId: lock.ownerAgentId,
      repelledByHumanTakeover: false,
      remainingRepellentMs: 0,
      reason: 'LOCKED_BY_OTHER_AGENT',
    };
  }

  return {
    allowed: true,
    ownerAgentId: lock.lockExpiresAtMs > nowMs ? lock.ownerAgentId : null,
    repelledByHumanTakeover: false,
    remainingRepellentMs: 0,
    reason: 'OK',
  };
}

/**
 * Computes GREEN / AMBER / RED homeostasis across all 12 Sanctum departments.
 */
export function computeAllDepartmentsHomeostasis(
  overrides: Partial<Record<SanctumDepartmentCode, Omit<DepartmentHealthInput, 'departmentCode'>>> = {},
  baseMetrics: HomeostasisMetrics = {
    apiErrorRate: 0.01,
    tokenBurnRatio: 0.25,
    whatsappSocketsHealthy: true,
  },
): DepartmentHomeostasisSnapshot[] {
  return SANCTUM_12_DEPARTMENT_CODES.map((departmentCode) => {
    const ov = overrides[departmentCode];
    const base = computeHomeostasisState({
      apiErrorRate: ov?.apiErrorRate ?? baseMetrics.apiErrorRate,
      tokenBurnRatio: ov?.tokenBurnRatio ?? baseMetrics.tokenBurnRatio,
      whatsappSocketsHealthy: ov?.whatsappSocketsHealthy ?? baseMetrics.whatsappSocketsHealthy,
      nowMs: ov?.nowMs ?? baseMetrics.nowMs,
    });

    const reasons = [...base.reasons.filter((r) => r !== 'nominal')];
    let band = mapMetabolicModeToBand(base.mode);
    let throttleFactor = base.throttleFactor;
    const slaRatio = ov?.slaRatio ?? 0.35;

    if (slaRatio >= 1.0) {
      band = 'RED';
      throttleFactor = Math.min(throttleFactor, 0.25);
      reasons.push('department_sla_breached');
    } else if (slaRatio >= 0.75 && band === 'GREEN') {
      band = 'AMBER';
      throttleFactor = Math.min(throttleFactor, 0.6);
      reasons.push('department_sla_elevated');
    }

    const metabolicMode: MetabolicMode =
      band === 'RED' ? 'RED_PROTECTIVE' : band === 'AMBER' ? 'AMBER_CONSERVE' : 'GREEN_ABUNDANT';

    return {
      departmentCode,
      band,
      metabolicMode,
      throttleFactor,
      reasons: reasons.length > 0 ? reasons : ['nominal'],
    };
  });
}

/**
 * Computes GREEN / AMBER / RED homeostasis per AEGIS codebase hotspot
 * (enforcing AEG-001 0 TS errors and AEG-042 < 350 lines).
 */
export function computeCodebaseHotspotHomeostasis(
  input: CodebaseHotspotInput,
): CodebaseHotspotHomeostasis {
  const limit = input.lineLimit ?? 350;
  const lineUtilizationRatio = Number((input.lineCount / Math.max(1, limit)).toFixed(3));
  const failureRate = input.recentFailureRate ?? 0;
  const reasons: string[] = [];

  if (input.tsErrorCount > 0) reasons.push('aeg_001_ts_errors_present');
  if (input.lineCount >= limit) reasons.push('aeg_042_line_ceiling_breached');
  if (failureRate >= 0.15) reasons.push('hotspot_failure_rate_critical');

  if (input.tsErrorCount > 0 || input.lineCount >= limit || failureRate >= 0.15) {
    return {
      hotspotPath: input.hotspotPath,
      band: 'RED',
      lineUtilizationRatio,
      tsErrorCount: input.tsErrorCount,
      reasons,
    };
  }

  if (lineUtilizationRatio >= 0.85 || failureRate >= 0.05) {
    if (lineUtilizationRatio >= 0.85) reasons.push('approaching_350_line_limit');
    if (failureRate >= 0.05) reasons.push('hotspot_failure_rate_elevated');
    return {
      hotspotPath: input.hotspotPath,
      band: 'AMBER',
      lineUtilizationRatio,
      tsErrorCount: 0,
      reasons,
    };
  }

  return {
    hotspotPath: input.hotspotPath,
    band: 'GREEN',
    lineUtilizationRatio,
    tsErrorCount: 0,
    reasons: ['nominal'],
  };
}
