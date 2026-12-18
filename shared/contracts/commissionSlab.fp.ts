/**
 * commissionSlab.fp.ts — Pure FP Commission Slab Engine (AEG-042 / AEG-046)
 *
 * Synced across White-Caves-Server and White-Caves-Frontend.
 * Supports both PROGRESSIVE (marginal per-bracket) and FLAT (whole-amount at reached tier)
 * calculation modes for UAE real estate brokerage Gross Commission Income (GCI).
 * Stateless — zero I/O, zero side effects.
 */

export type CommissionCalculationMode = 'PROGRESSIVE' | 'FLAT';

export interface CommissionSlabTier {
  readonly minAed: number;
  readonly maxAed: number | null; // null = open-ended top tier (e.g. 100,001+)
  readonly agentSharePercent: number; // 0..100 (e.g. 50, 55, 60, 65, 70)
}

export interface SlabBracketBreakdown {
  readonly minAed: number;
  readonly maxAed: number | null;
  readonly agentSharePercent: number;
  readonly taxableSliceAed: number;
  readonly agentPayoutAed: number;
  readonly houseShareAed: number;
}

export interface CommissionSlabSimulationResult {
  readonly grossGciAed: number;
  readonly mode: CommissionCalculationMode;
  readonly agentPayoutAed: number;
  readonly houseShareAed: number;
  readonly effectiveAgentPercent: number;
  readonly effectiveAgentRatio: number;
  readonly matchedTier: CommissionSlabTier | null;
  readonly breakdown: readonly SlabBracketBreakdown[];
}

export interface SlabValidationResult {
  readonly valid: boolean;
  readonly errors: readonly string[];
}

export const DEFAULT_COMMISSION_SLABS: readonly CommissionSlabTier[] = [
  { minAed: 1, maxAed: 25_000, agentSharePercent: 50 },
  { minAed: 25_001, maxAed: 50_000, agentSharePercent: 55 },
  { minAed: 50_001, maxAed: 75_000, agentSharePercent: 60 },
  { minAed: 75_001, maxAed: 100_000, agentSharePercent: 65 },
  { minAed: 100_001, maxAed: null, agentSharePercent: 70 },
] as const;

const roundAed = (value: number): number => Math.round((value + Number.EPSILON) * 100) / 100;

export function validateCommissionSlabs(
  slabs: readonly CommissionSlabTier[]
): SlabValidationResult {
  const errors: string[] = [];

  if (!Array.isArray(slabs) || slabs.length === 0) {
    return { valid: false, errors: ['At least one commission slab tier is required.'] };
  }

  for (let i = 0; i < slabs.length; i += 1) {
    const tier = slabs[i];
    if (!Number.isFinite(tier.minAed) || tier.minAed < 0) {
      errors.push(`Tier ${i + 1}: minAed must be a non-negative finite number.`);
    }
    if (tier.maxAed !== null) {
      if (!Number.isFinite(tier.maxAed) || tier.maxAed < tier.minAed) {
        errors.push(`Tier ${i + 1}: maxAed must be >= minAed.`);
      }
    } else if (i !== slabs.length - 1) {
      errors.push(`Tier ${i + 1}: only the final tier may have maxAed = null.`);
    }

    if (
      !Number.isFinite(tier.agentSharePercent) ||
      tier.agentSharePercent <= 0 ||
      tier.agentSharePercent > 100
    ) {
      errors.push(`Tier ${i + 1}: agentSharePercent must be between 1 and 100.`);
    }

    if (i > 0) {
      const prev = slabs[i - 1];
      if (prev.maxAed !== null) {
        if (tier.minAed <= prev.maxAed) {
          errors.push(
            `Tier ${i + 1}: minAed (${tier.minAed}) overlaps previous tier maxAed (${prev.maxAed}).`
          );
        } else if (tier.minAed > prev.maxAed + 1) {
          errors.push(
            `Tier ${i + 1}: gap detected between previous maxAed (${prev.maxAed}) and minAed (${tier.minAed}).`
          );
        }
      }
    }
  }

  return { valid: errors.length === 0, errors };
}

export function findMatchingSlabTier(
  grossGciAed: number,
  slabs: readonly CommissionSlabTier[] = DEFAULT_COMMISSION_SLABS
): CommissionSlabTier | null {
  if (!Number.isFinite(grossGciAed) || grossGciAed <= 0 || slabs.length === 0) {
    return null;
  }
  for (const tier of slabs) {
    const withinLower = grossGciAed >= tier.minAed || (tier.minAed === 1 && grossGciAed > 0);
    const withinUpper = tier.maxAed === null || grossGciAed <= tier.maxAed;
    if (withinLower && withinUpper) {
      return tier;
    }
  }
  return slabs[slabs.length - 1] ?? null;
}

export function calculateFlatSlabPayout(
  grossGciAed: number,
  slabs: readonly CommissionSlabTier[] = DEFAULT_COMMISSION_SLABS
): CommissionSlabSimulationResult {
  const validGross = roundAed(Math.max(0, Number(grossGciAed) || 0));
  if (validGross <= 0 || slabs.length === 0) {
    return {
      grossGciAed: 0,
      mode: 'FLAT',
      agentPayoutAed: 0,
      houseShareAed: 0,
      effectiveAgentPercent: 0,
      effectiveAgentRatio: 0,
      matchedTier: null,
      breakdown: [],
    };
  }

  const matched = findMatchingSlabTier(validGross, slabs);
  const pct = matched ? matched.agentSharePercent : 0;
  const agentPayoutAed = roundAed((validGross * pct) / 100);
  const houseShareAed = roundAed(validGross - agentPayoutAed);

  return {
    grossGciAed: validGross,
    mode: 'FLAT',
    agentPayoutAed,
    houseShareAed,
    effectiveAgentPercent: roundAed(pct),
    effectiveAgentRatio: roundAed(pct / 100),
    matchedTier: matched,
    breakdown: matched
      ? [
          {
            minAed: matched.minAed,
            maxAed: matched.maxAed,
            agentSharePercent: matched.agentSharePercent,
            taxableSliceAed: validGross,
            agentPayoutAed,
            houseShareAed,
          },
        ]
      : [],
  };
}

export function calculateProgressiveSlabPayout(
  grossGciAed: number,
  slabs: readonly CommissionSlabTier[] = DEFAULT_COMMISSION_SLABS
): CommissionSlabSimulationResult {
  const validGross = roundAed(Math.max(0, Number(grossGciAed) || 0));
  if (validGross <= 0 || slabs.length === 0) {
    return {
      grossGciAed: 0,
      mode: 'PROGRESSIVE',
      agentPayoutAed: 0,
      houseShareAed: 0,
      effectiveAgentPercent: 0,
      effectiveAgentRatio: 0,
      matchedTier: null,
      breakdown: [],
    };
  }

  const breakdown: SlabBracketBreakdown[] = [];
  let totalAgentPayout = 0;
  let matchedTier: CommissionSlabTier | null = null;

  for (let i = 0; i < slabs.length; i += 1) {
    const tier = slabs[i];
    const lowerBound = i === 0 ? 0 : (slabs[i - 1].maxAed ?? tier.minAed - 1);
    if (validGross <= lowerBound) break;

    const upperBound = tier.maxAed === null ? validGross : Math.min(validGross, tier.maxAed);
    const slice = roundAed(Math.max(0, upperBound - lowerBound));
    if (slice <= 0) continue;

    const sliceAgent = roundAed((slice * tier.agentSharePercent) / 100);
    const sliceHouse = roundAed(slice - sliceAgent);
    totalAgentPayout = roundAed(totalAgentPayout + sliceAgent);
    matchedTier = tier;

    breakdown.push({
      minAed: tier.minAed,
      maxAed: tier.maxAed,
      agentSharePercent: tier.agentSharePercent,
      taxableSliceAed: slice,
      agentPayoutAed: sliceAgent,
      houseShareAed: sliceHouse,
    });
  }

  const houseShareAed = roundAed(validGross - totalAgentPayout);
  const effectiveAgentPercent =
    validGross > 0 ? roundAed((totalAgentPayout / validGross) * 100) : 0;

  return {
    grossGciAed: validGross,
    mode: 'PROGRESSIVE',
    agentPayoutAed: totalAgentPayout,
    houseShareAed,
    effectiveAgentPercent,
    effectiveAgentRatio: roundAed(effectiveAgentPercent / 100),
    matchedTier,
    breakdown,
  };
}

export function simulateCommissionSlab(
  grossGciAed: number,
  slabs: readonly CommissionSlabTier[] = DEFAULT_COMMISSION_SLABS,
  mode: CommissionCalculationMode = 'PROGRESSIVE'
): CommissionSlabSimulationResult {
  return mode === 'FLAT'
    ? calculateFlatSlabPayout(grossGciAed, slabs)
    : calculateProgressiveSlabPayout(grossGciAed, slabs);
}

export function slabsDifferFromDefault(
  slabs: readonly CommissionSlabTier[],
  baseline: readonly CommissionSlabTier[] = DEFAULT_COMMISSION_SLABS
): boolean {
  if (slabs.length !== baseline.length) return true;
  return slabs.some(
    (tier, idx) =>
      tier.minAed !== baseline[idx].minAed ||
      tier.maxAed !== baseline[idx].maxAed ||
      tier.agentSharePercent !== baseline[idx].agentSharePercent
  );
}
