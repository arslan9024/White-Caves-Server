/**
 * fleetBootPolicy.fp.ts — Pure boot priority, jittered cooldown, host admission,
 * and per-line exponential backoff policy for 24/7 serial fleet boot.
 * AEG-042 (<350 lines) | AEG-046 (Pure FP)
 */

import { isSovereignMasterPhone } from './fleet/fleetCanonicalIndex.fp.js';
import { FLEET_MASTER_SESSION_ID } from './fleet.constants.js';

export const MASTER_SESSION_ID = FLEET_MASTER_SESSION_ID;
export const BASE_BOOT_COOLDOWN_MS = 8_000;
export const BOOT_COOLDOWN_JITTER_MS = 4_000;
export const DEFAULT_MIN_FREE_RAM_MB = 512;
export const DEFAULT_MAX_CPU_LOAD_RATIO = 0.9;
export const DEFAULT_BACKOFF_BASE_MS = 5_000;
export const DEFAULT_BACKOFF_MAX_MS = 300_000;

export interface BootCandidate {
  readonly phoneDigits: string;
  readonly priority?: number;
  readonly consecutiveFailures?: number;
}

export interface HostResourceSnapshot {
  readonly freeRamMb: number;
  readonly totalRamMb: number;
  readonly loadAvg1m: number;
  readonly cpuCount: number;
}

export interface HostAdmissionResult {
  readonly admitted: boolean;
  readonly reason?: 'LOW_RAM' | 'HIGH_CPU';
  readonly freeRamMb: number;
  readonly cpuLoadRatio: number;
}

/**
 * Sorts boot candidates master-first (`session-master` / `FLEET_MASTER_PHONE_DIGITS` = 0),
 * then by explicit priority ascending, then lexicographically by `phoneDigits`.
 */
export function sortBootCandidatesMasterFirst<T extends BootCandidate>(
  candidates: readonly T[],
): T[] {
  return [...candidates].sort((a, b) => {
    const aMaster = a.phoneDigits === MASTER_SESSION_ID || isSovereignMasterPhone(a.phoneDigits);
    const bMaster = b.phoneDigits === MASTER_SESSION_ID || isSovereignMasterPhone(b.phoneDigits);
    const aRank = aMaster ? 0 : (a.priority ?? 10);
    const bRank = bMaster ? 0 : (b.priority ?? 10);
    if (aRank !== bRank) return aRank - bRank;
    return a.phoneDigits.localeCompare(b.phoneDigits);
  });
}

/**
 * Computes jittered serial boot cooldown: 8s base + 0..4s random jitter.
 */
export function computeJitteredBootCooldownMs(rng: () => number = Math.random): number {
  const clamped = Math.max(0, Math.min(0.999999, rng()));
  return BASE_BOOT_COOLDOWN_MS + Math.floor(clamped * BOOT_COOLDOWN_JITTER_MS);
}

/**
 * Evaluates whether host RAM and CPU load allow launching another Chromium instance.
 */
export function evaluateHostBootAdmission(
  snapshot: HostResourceSnapshot,
  minFreeRamMb = DEFAULT_MIN_FREE_RAM_MB,
  maxCpuLoadRatio = DEFAULT_MAX_CPU_LOAD_RATIO,
): HostAdmissionResult {
  const cpuCount = Math.max(1, snapshot.cpuCount);
  const cpuLoadRatio = snapshot.loadAvg1m / cpuCount;

  if (snapshot.freeRamMb < minFreeRamMb) {
    return {
      admitted: false,
      reason: 'LOW_RAM',
      freeRamMb: snapshot.freeRamMb,
      cpuLoadRatio,
    };
  }

  if (cpuLoadRatio > maxCpuLoadRatio) {
    return {
      admitted: false,
      reason: 'HIGH_CPU',
      freeRamMb: snapshot.freeRamMb,
      cpuLoadRatio,
    };
  }

  return {
    admitted: true,
    freeRamMb: snapshot.freeRamMb,
    cpuLoadRatio,
  };
}

/**
 * Computes per-line exponential backoff with cap and optional jitter.
 */
export function computeSimExponentialBackoffMs(
  attempt: number,
  baseMs = DEFAULT_BACKOFF_BASE_MS,
  maxMs = DEFAULT_BACKOFF_MAX_MS,
  rng: () => number = Math.random,
): number {
  const safeAttempt = Math.max(0, Math.floor(attempt));
  const raw = Math.min(maxMs, baseMs * Math.pow(2, safeAttempt));
  const jitter = Math.floor(Math.max(0, Math.min(0.999999, rng())) * Math.min(2_000, raw * 0.2));
  return Math.min(maxMs, raw + jitter);
}
