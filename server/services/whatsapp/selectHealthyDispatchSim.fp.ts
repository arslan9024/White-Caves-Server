// ============================================================================
// FILE: White-Caves-Server/server/services/whatsapp/selectHealthyDispatchSim.fp.ts
// AEGIS V6.0 | Pure FP Selector (< 350 lines) | Dubai GST Curfew (08:00-20:00)
// ============================================================================

export type DispatchRole = 'MASTER' | 'CAPTAIN' | 'HUNTER' | 'AGENT';

export interface DispatchCandidateSim {
  readonly simId: string;
  readonly phoneNumber: string;
  readonly role: DispatchRole;
  readonly status: string;
  readonly deviceLinked: boolean;
  readonly threeWayVerified: boolean;
  readonly healthScore: number;
  readonly dailySentCount: number;
  readonly dailyQuotaLimit: number;
  readonly cooldownUntil: string | null;
  readonly lastDispatchedAt: string | null;
}

export interface DispatchSelectionResult {
  readonly allowed: boolean;
  readonly reason: string;
  readonly selectedSim: DispatchCandidateSim | null;
}

const ROLE_WEIGHT: Record<DispatchRole, number> = {
  AGENT: 1,
  HUNTER: 2,
  CAPTAIN: 3,
  MASTER: 4, // Preserve MASTER for high-priority escalations unless others are exhausted
};

/** Checks whether the given timestamp falls inside Dubai (Asia/Dubai, UTC+4) 08:00–20:00 GST */
export const isWithinDubaiDispatchCurfew = (now: Date = new Date()): boolean => {
  const gstHourStr = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Dubai',
    hour: 'numeric',
    hour12: false,
  }).format(now);
  const hour = Number(gstHourStr);
  return hour >= 8 && hour < 20;
};

/** Pure O(N) Map selector picking the healthiest, least-used READY + threeWayVerified SIM */
export const selectHealthyDispatchSim = (
  fleetMap: ReadonlyMap<string, DispatchCandidateSim>,
  options: {
    readonly now?: Date;
    readonly minHealthScore?: number;
    readonly preferredRoles?: readonly DispatchRole[];
    readonly bypassCurfewForInboundReply?: boolean;
  } = {}
): DispatchSelectionResult => {
  const now = options.now ?? new Date();
  const minHealth = options.minHealthScore ?? 70;

  if (!options.bypassCurfewForInboundReply && !isWithinDubaiDispatchCurfew(now)) {
    return {
      allowed: false,
      reason: 'OUTSIDE_DUBAI_GST_CURFEW (Allowed window: 08:00–20:00 Asia/Dubai)',
      selectedSim: null,
    };
  }

  const nowMs = now.getTime();
  const eligible: DispatchCandidateSim[] = [];

  for (const sim of fleetMap.values()) {
    if (sim.simId.includes('00000') || sim.phoneNumber.endsWith('00000')) continue;
    if (sim.status !== 'READY' || !sim.deviceLinked || !sim.threeWayVerified) continue;
    if (sim.healthScore < minHealth) continue;
    if (sim.dailySentCount >= sim.dailyQuotaLimit) continue;
    if (sim.cooldownUntil && new Date(sim.cooldownUntil).getTime() > nowMs) continue;
    if (options.preferredRoles?.length && !options.preferredRoles.includes(sim.role)) continue;

    eligible.push(sim);
  }

  if (eligible.length === 0) {
    return {
      allowed: false,
      reason: 'NO_HEALTHY_VERIFIED_SIM_AVAILABLE',
      selectedSim: null,
    };
  }

  eligible.sort((a, b) => {
    const roleDiff = ROLE_WEIGHT[a.role] - ROLE_WEIGHT[b.role];
    if (roleDiff !== 0) return roleDiff;

    const loadA = a.dailySentCount / Math.max(1, a.dailyQuotaLimit);
    const loadB = b.dailySentCount / Math.max(1, b.dailyQuotaLimit);
    if (Math.abs(loadA - loadB) > 0.01) return loadA - loadB;

    return b.healthScore - a.healthScore;
  });

  return {
    allowed: true,
    reason: 'SELECTED_HEALTHY_VERIFIED_SIM',
    selectedSim: eligible[0],
  };
};
