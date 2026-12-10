/**
 * semanticReasoning.fp.ts
 * White Caves Real Estate LLC — AI Nina Semantic & Market-Comp Reasoning (AEG-042)
 *
 * Provides:
 *  1. Semantic objection clustering across Dubai real estate conversations
 *  2. DLD / Ejari market-comp anchoring for valuation & yield justification
 *  3. Automated A/B playbook selection (UCB1 exploration-exploitation)
 */

export type ObjectionClusterId =
  | 'COMMISSION_FEE'
  | 'EXCLUSIVITY_RESISTANCE'
  | 'TIMING_DELAY'
  | 'VALUATION_GAP'
  | 'TENANT_OCCUPANCY'
  | 'REGULATORY_DLD_EJARI'
  | 'OTHER';

export interface ObjectionCluster {
  clusterId: ObjectionClusterId;
  count: number;
  samples: string[];
  recommendedPivot: string;
}

export interface ObjectionClusterResult {
  totalObjections: number;
  dominantCluster: ObjectionClusterId;
  clusters: ObjectionCluster[];
}

const OBJECTION_CLUSTER_RULES: Array<{
  id: ObjectionClusterId;
  pattern: RegExp;
  pivot: string;
}> = [
  {
    id: 'COMMISSION_FEE',
    pattern: /\b(commission|fee|2%|5%|agency fee|brokerage|too high|discount)\b/i,
    pivot: 'Anchor on net-in-pocket return after DLD/Ejari compliance and verified buyer/tenant screening.',
  },
  {
    id: 'EXCLUSIVITY_RESISTANCE',
    pattern: /\b(exclusive|exclusivity|sole|other agents|multiple brokers|open listing)\b/i,
    pivot: 'Offer a 30-day performance-gated mandate with weekly DLD/portal telemetry.',
  },
  {
    id: 'TIMING_DELAY',
    pattern: /\b(later|next month|after ramadan|not ready|wait|busy|call me back)\b/i,
    pivot: 'Lock a zero-obligation market-comp snapshot now so you have a baseline when ready.',
  },
  {
    id: 'VALUATION_GAP',
    pattern: /\b(price|worth more|too low|higher rent|market value|valuation|aed)\b/i,
    pivot: 'Compare against recent DLD registered transactions and Ejari renewals in the same cluster.',
  },
  {
    id: 'TENANT_OCCUPANCY',
    pattern: /\b(tenant|occupied|vacate|notice|ejari|renewal|cheque)\b/i,
    pivot: 'Align handover timeline with statutory 12-month notarized notice or existing Ejari expiry.',
  },
  {
    id: 'REGULATORY_DLD_EJARI',
    pattern: /\b(dld|rera|trakheesi|form a|noc|title deed|oqood|escrow)\b/i,
    pivot: 'Handle full DLD/RERA Form A & Trakheesi compliance end-to-end with zero admin burden.',
  },
];

export function clusterObjectionsSemantically(objections: string[]): ObjectionClusterResult {
  const buckets = new Map<ObjectionClusterId, { samples: string[]; pivot: string }>();

  for (const raw of objections) {
    const text = raw.trim();
    if (!text) continue;

    let matched: { id: ObjectionClusterId; pivot: string } = {
      id: 'OTHER',
      pivot: 'Acknowledge concern, clarify primary goal (yield vs. liquidity), and propose next step.',
    };

    for (const rule of OBJECTION_CLUSTER_RULES) {
      if (rule.pattern.test(text)) {
        matched = { id: rule.id, pivot: rule.pivot };
        break;
      }
    }

    const existing = buckets.get(matched.id) ?? { samples: [], pivot: matched.pivot };
    existing.samples.push(text);
    buckets.set(matched.id, existing);
  }

  const clusters: ObjectionCluster[] = Array.from(buckets.entries())
    .map(([clusterId, data]) => ({
      clusterId,
      count: data.samples.length,
      samples: data.samples,
      recommendedPivot: data.pivot,
    }))
    .sort((a, b) => b.count - a.count);

  return {
    totalObjections: clusters.reduce((sum, c) => sum + c.count, 0),
    dominantCluster: clusters[0]?.clusterId ?? 'OTHER',
    clusters,
  };
}

export interface MarketCompAnchorInput {
  clusterName: string;
  dealType: 'SALE' | 'LEASE';
  quotedAed: number;
  areaSqFt: number;
  dldMedianPricePerSqFtAed?: number;
  ejariMedianAnnualRentAed?: number;
}

export interface MarketCompAnchorResult {
  clusterName: string;
  dealType: 'SALE' | 'LEASE';
  quotedPerSqFtAed: number;
  benchmarkAed: number;
  variancePercent: number;
  positioning: 'UNDERPRICED' | 'AT_MARKET' | 'PREMIUM';
  anchorLine: string;
}

export function anchorDldEjariMarketComp(input: MarketCompAnchorInput): MarketCompAnchorResult {
  const safeSqFt = Math.max(1, input.areaSqFt);
  const quotedPerSqFtAed = Number((input.quotedAed / safeSqFt).toFixed(2));

  if (input.dealType === 'SALE') {
    const benchmark = input.dldMedianPricePerSqFtAed ?? quotedPerSqFtAed;
    const variancePercent = benchmark > 0
      ? Number((((quotedPerSqFtAed - benchmark) / benchmark) * 100).toFixed(1))
      : 0;
    const positioning =
      variancePercent <= -5 ? 'UNDERPRICED' : variancePercent >= 5 ? 'PREMIUM' : 'AT_MARKET';
    return {
      clusterName: input.clusterName,
      dealType: 'SALE',
      quotedPerSqFtAed,
      benchmarkAed: benchmark,
      variancePercent,
      positioning,
      anchorLine: `DLD ${input.clusterName} median is AED ${benchmark.toLocaleString()}/sqft (quoted AED ${quotedPerSqFtAed.toLocaleString()}/sqft, ${variancePercent >= 0 ? '+' : ''}${variancePercent}%).`,
    };
  }

  const benchmark = input.ejariMedianAnnualRentAed ?? input.quotedAed;
  const variancePercent = benchmark > 0
    ? Number((((input.quotedAed - benchmark) / benchmark) * 100).toFixed(1))
    : 0;
  const positioning =
    variancePercent <= -5 ? 'UNDERPRICED' : variancePercent >= 5 ? 'PREMIUM' : 'AT_MARKET';
  return {
    clusterName: input.clusterName,
    dealType: 'LEASE',
    quotedPerSqFtAed,
    benchmarkAed: benchmark,
    variancePercent,
    positioning,
    anchorLine: `Ejari ${input.clusterName} median annual rent is AED ${benchmark.toLocaleString()} (quoted AED ${input.quotedAed.toLocaleString()}, ${variancePercent >= 0 ? '+' : ''}${variancePercent}%).`,
  };
}

export interface AbPlaybookCandidate {
  dealId: string;
  clusterName: string;
  winCount: number;
  lossCount: number;
  closingCtas: string[];
}

export interface AbPlaybookSelection {
  selectedDealId: string | null;
  ucbScore: number;
  winRate: number;
  totalTrials: number;
}

/**
 * Automated A/B playbook selection using UCB1 (Upper Confidence Bound)
 * to balance proven high-converting playbooks with under-tested variants.
 */
export function selectAbPlaybook(candidates: AbPlaybookCandidate[]): AbPlaybookSelection {
  if (candidates.length === 0) {
    return { selectedDealId: null, ucbScore: 0, winRate: 0, totalTrials: 0 };
  }

  const totalTrials = candidates.reduce((sum, c) => sum + c.winCount + c.lossCount, 0);
  const logTotal = Math.log(Math.max(2, totalTrials));

  let best = candidates[0];
  let bestScore = -1;
  let bestWinRate = 0;

  for (const candidate of candidates) {
    const trials = candidate.winCount + candidate.lossCount;
    if (trials === 0) {
      return {
        selectedDealId: candidate.dealId,
        ucbScore: Number.POSITIVE_INFINITY,
        winRate: 0,
        totalTrials,
      };
    }
    const winRate = candidate.winCount / trials;
    const ucbScore = Number((winRate + Math.sqrt((2 * logTotal) / trials)).toFixed(4));
    if (ucbScore > bestScore) {
      bestScore = ucbScore;
      best = candidate;
      bestWinRate = Number(winRate.toFixed(4));
    }
  }

  return {
    selectedDealId: best.dealId,
    ucbScore: bestScore,
    winRate: bestWinRate,
    totalTrials,
  };
}
