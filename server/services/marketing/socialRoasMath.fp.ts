/**
 * ============================================================================
 * SOCIAL ROAS MATH — PURE FP CALCULATIONS (AEG-046)
 * ============================================================================
 * Pure functions for CPL, conversion rates, net commission, and ROAS.
 * ============================================================================
 */

import type { SocialRoasMetrics } from '../../../../shared/contracts/socialMarketing.contracts.js';

export interface SocialRoasInput {
  readonly adSpendAed: number;
  readonly impressions: number;
  readonly clicks: number;
  readonly leadsGenerated: number;
  readonly viewingsBooked: number;
  readonly closedDealsCount: number;
  readonly grossCommissionAed: number;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function calculateSocialRoas(input: SocialRoasInput): SocialRoasMetrics {
  const adSpendAed = Math.max(0, input.adSpendAed);
  const leadsGenerated = Math.max(0, input.leadsGenerated);
  const viewingsBooked = Math.max(0, input.viewingsBooked);
  const closedDealsCount = Math.max(0, input.closedDealsCount);
  const grossCommissionAed = Math.max(0, input.grossCommissionAed);

  const cplAed = leadsGenerated > 0 ? round2(adSpendAed / leadsGenerated) : 0;
  const leadToViewingRatePct =
    leadsGenerated > 0 ? round2((viewingsBooked / leadsGenerated) * 100) : 0;
  const viewingToCloseRatePct =
    viewingsBooked > 0 ? round2((closedDealsCount / viewingsBooked) * 100) : 0;
  const roasMultiplier =
    adSpendAed > 0 ? round2(grossCommissionAed / adSpendAed) : 0;
  const netCommissionAed = round2(grossCommissionAed - adSpendAed);

  return {
    adSpendAed,
    impressions: Math.max(0, input.impressions),
    clicks: Math.max(0, input.clicks),
    leadsGenerated,
    viewingsBooked,
    closedDealsCount,
    grossCommissionAed,
    cplAed,
    leadToViewingRatePct,
    viewingToCloseRatePct,
    roasMultiplier,
    netCommissionAed,
  };
}

export function aggregateSocialRoas(
  items: ReadonlyArray<SocialRoasInput>,
): SocialRoasMetrics {
  const totals = items.reduce<SocialRoasInput>(
    (acc, item) => ({
      adSpendAed: acc.adSpendAed + Math.max(0, item.adSpendAed),
      impressions: acc.impressions + Math.max(0, item.impressions),
      clicks: acc.clicks + Math.max(0, item.clicks),
      leadsGenerated: acc.leadsGenerated + Math.max(0, item.leadsGenerated),
      viewingsBooked: acc.viewingsBooked + Math.max(0, item.viewingsBooked),
      closedDealsCount: acc.closedDealsCount + Math.max(0, item.closedDealsCount),
      grossCommissionAed:
        acc.grossCommissionAed + Math.max(0, item.grossCommissionAed),
    }),
    {
      adSpendAed: 0,
      impressions: 0,
      clicks: 0,
      leadsGenerated: 0,
      viewingsBooked: 0,
      closedDealsCount: 0,
      grossCommissionAed: 0,
    },
  );

  return calculateSocialRoas(totals);
}
