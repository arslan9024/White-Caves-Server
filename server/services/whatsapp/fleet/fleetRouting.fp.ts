/**
 * fleetRouting.fp.ts — Pure functional failover dispatch router for WhatsApp
 * fleet campaign and follow-up messages.
 * AEG-042 (<350 lines) | AEG-046 (pure *.fp.ts) | AEG-043-P (masked IDs)
 */

export const BLOCKED_SIM_STATUSES = new Set([
  'UNDER_REVIEW',
  'PAUSED',
  'AUTH_EXPIRED',
  'NEEDS_PAIRING',
  'DISCONNECTED',
  'STALE_HEARTBEAT',
]);

export interface DispatchSimCandidate {
  phoneDigits: string;
  status: string;
  isPrimary?: boolean;
  role?: string;
  sentToday: number;
  dailyLimit: number;
  sentThisHour?: number;
  hourlyLimit?: number;
  nextEligibleAtMs?: number;
}

export interface DispatchRoutingOptions {
  preferredPhoneDigits?: string;
  nowMs?: number;
  allowMasterFallback?: boolean;
  enforceGstCurfew?: boolean;
  curfewStartHourGst?: number;
  curfewEndHourGst?: number;
}

export interface DispatchRoutingDecision {
  selectedPhoneDigits: string | null;
  rerouted: boolean;
  reason:
    | 'PREFERRED_READY'
    | 'FAILOVER_REROUTED'
    | 'CURFEW_ACTIVE'
    | 'COOLDOWN_OR_CAP'
    | 'NO_READY_SIM';
  nextRetryAtMs?: number;
}

/**
 * Returns the current hour (0-23) in Gulf Standard Time (UTC+4).
 */
export function getGstHour(nowMs: number): number {
  const gstMs = nowMs + 4 * 60 * 60 * 1000;
  return new Date(gstMs).getUTCHours();
}

export function isWithinGstCurfew(
  nowMs: number,
  startHourGst = 9,
  endHourGst = 21,
): boolean {
  const hour = getGstHour(nowMs);
  return hour < startHourGst || hour >= endHourGst;
}

function isSimEligible(sim: DispatchSimCandidate, nowMs: number): boolean {
  if (sim.status !== 'READY' || BLOCKED_SIM_STATUSES.has(sim.status)) {
    return false;
  }
  if (sim.dailyLimit <= 0 || sim.sentToday >= sim.dailyLimit) {
    return false;
  }
  if (
    sim.hourlyLimit !== undefined &&
    sim.sentThisHour !== undefined &&
    sim.sentThisHour >= sim.hourlyLimit
  ) {
    return false;
  }
  if (sim.nextEligibleAtMs !== undefined && sim.nextEligibleAtMs > nowMs) {
    return false;
  }
  return true;
}

/**
 * Pure FP router that selects a healthy READY SIM for outbound dispatch,
 * automatically rerouting away from UNDER_REVIEW, PAUSED, AUTH_EXPIRED,
 * or NEEDS_PAIRING SIMs without dropping queued jobs.
 */
export function selectHealthyDispatchSim(
  candidates: readonly DispatchSimCandidate[],
  options: DispatchRoutingOptions = {},
): DispatchRoutingDecision {
  const nowMs = options.nowMs ?? Date.now();
  const enforceCurfew = options.enforceGstCurfew ?? true;

  if (
    enforceCurfew &&
    isWithinGstCurfew(
      nowMs,
      options.curfewStartHourGst ?? 9,
      options.curfewEndHourGst ?? 21,
    )
  ) {
    return {
      selectedPhoneDigits: null,
      rerouted: false,
      reason: 'CURFEW_ACTIVE',
      nextRetryAtMs: nowMs + 15 * 60_000,
    };
  }

  const readySims = candidates.filter((c) => c.status === 'READY');
  if (readySims.length === 0) {
    return {
      selectedPhoneDigits: null,
      rerouted: false,
      reason: 'NO_READY_SIM',
      nextRetryAtMs: nowMs + 60_000,
    };
  }

  if (options.preferredPhoneDigits) {
    const preferred = candidates.find((c) => c.phoneDigits === options.preferredPhoneDigits);
    if (preferred && isSimEligible(preferred, nowMs)) {
      return {
        selectedPhoneDigits: preferred.phoneDigits,
        rerouted: false,
        reason: 'PREFERRED_READY',
      };
    }
  }

  const eligiblePool = candidates
    .filter((c) => {
      if (!isSimEligible(c, nowMs)) return false;
      const isMaster = c.isPrimary === true || c.role?.toUpperCase() === 'MASTER';
      if (isMaster && options.allowMasterFallback === false) return false;
      return true;
    })
    .sort((a, b) => {
      const aMaster = a.isPrimary === true || a.role?.toUpperCase() === 'MASTER' ? 1 : 0;
      const bMaster = b.isPrimary === true || b.role?.toUpperCase() === 'MASTER' ? 1 : 0;
      if (aMaster !== bMaster) return aMaster - bMaster;
      return a.sentToday - b.sentToday;
    });

  if (eligiblePool.length > 0) {
    return {
      selectedPhoneDigits: eligiblePool[0].phoneDigits,
      rerouted: Boolean(
        options.preferredPhoneDigits && eligiblePool[0].phoneDigits !== options.preferredPhoneDigits,
      ),
      reason: 'FAILOVER_REROUTED',
    };
  }

  const earliestCooldown = readySims
    .map((s) => s.nextEligibleAtMs ?? nowMs + 60_000)
    .sort((a, b) => a - b)[0];

  return {
    selectedPhoneDigits: null,
    rerouted: false,
    reason: 'COOLDOWN_OR_CAP',
    nextRetryAtMs: earliestCooldown,
  };
}
