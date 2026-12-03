/**
 * leasingGraphMatcher.fp.ts — Pure FP module (AEG-046)
 *
 * Tenant-to-Unit Instant Match Graph.
 * Stateless — no I/O, no side effects.
 *
 * Scores active tenants against available units by:
 *   - Community / cluster match (30 pts)
 *   - Bedrooms match (25 pts)
 *   - Budget within ±10% (25 pts)
 *   - Cheque count compatibility 1–4 cheques (10 pts)
 *   - Move-in urgency (10 pts)
 * Total: 0–100 match score.
 */

export type TenantLeadProfile = {
  leadId: string;
  tenantName: string;
  preferredCluster: string;
  bedrooms: number;
  budgetAed: number;
  preferredCheques: number; // 1-4
  moveInDays: number; // 0 = immediate, 30 = within 1 month
};

export type AvailableUnitNode = {
  unitId: string;
  title: string;
  cluster: string;
  bedrooms: number;
  annualRentAed: number;
  maxCheques: number; // 1-4
};

export type LeasingMatchEdge = {
  leadId: string;
  tenantName: string;
  unitId: string;
  unitTitle: string;
  cluster: string;
  annualRentAed: number;
  score: number; // 0-100
  reasons: string[];
};

function normalizeCluster(cluster: string): string {
  return cluster.trim().toLowerCase();
}

/**
 * Score a single tenant lead against a single available unit (0–100).
 */
export function scoreTenantUnitPair(
  lead: TenantLeadProfile,
  unit: AvailableUnitNode,
): LeasingMatchEdge {
  let score = 0;
  const reasons: string[] = [];

  // 1. Community / cluster (30 pts)
  const leadCluster = normalizeCluster(lead.preferredCluster);
  const unitCluster = normalizeCluster(unit.cluster);
  if (leadCluster && unitCluster) {
    if (leadCluster === unitCluster) {
      score += 30;
      reasons.push(`Exact cluster match (${unit.cluster})`);
    } else if (
      unitCluster.includes(leadCluster) ||
      leadCluster.includes(unitCluster)
    ) {
      score += 20;
      reasons.push(`Adjacent cluster match (${unit.cluster})`);
    }
  }

  // 2. Bedrooms (25 pts)
  if (lead.bedrooms === unit.bedrooms) {
    score += 25;
    reasons.push(`${unit.bedrooms}BR exact match`);
  } else if (Math.abs(lead.bedrooms - unit.bedrooms) === 1) {
    score += 10;
    reasons.push(`±1BR (${unit.bedrooms}BR)`);
  }

  // 3. Budget ±10% (25 pts)
  if (lead.budgetAed > 0 && unit.annualRentAed > 0) {
    const diffRatio =
      Math.abs(unit.annualRentAed - lead.budgetAed) / lead.budgetAed;
    if (diffRatio <= 0.1) {
      score += 25;
      reasons.push('Within ±10% budget');
    } else if (diffRatio <= 0.2) {
      score += 12;
      reasons.push('Within ±20% budget');
    }
  }

  // 4. Cheque count 1–4 (10 pts)
  if (unit.maxCheques >= lead.preferredCheques) {
    score += 10;
    reasons.push(`Supports ${lead.preferredCheques} cheques`);
  } else if (unit.maxCheques >= 1) {
    score += 4;
  }

  // 5. Move-in urgency (10 pts)
  if (lead.moveInDays <= 14) {
    score += 10;
    reasons.push('Immediate move-in (≤14d)');
  } else if (lead.moveInDays <= 30) {
    score += 6;
    reasons.push('Move-in ≤30d');
  } else {
    score += 2;
  }

  return {
    leadId: lead.leadId,
    tenantName: lead.tenantName,
    unitId: unit.unitId,
    unitTitle: unit.title,
    cluster: unit.cluster,
    annualRentAed: unit.annualRentAed,
    score: Math.min(100, score),
    reasons,
  };
}

/**
 * Find top N matching units for a given tenant lead.
 */
export function matchTenantToUnits(
  lead: TenantLeadProfile,
  units: AvailableUnitNode[],
  topN = 3,
): LeasingMatchEdge[] {
  return units
    .map((unit: any) => scoreTenantUnitPair(lead, unit))
    .sort((a: any, b: any) => b.score - a.score)
    .slice(0, topN);
}

/**
 * Build a ranked bipartite match graph across all active leads and units.
 */
export function buildLeasingMatchGraph(
  leads: TenantLeadProfile[],
  units: AvailableUnitNode[],
  minScore = 50,
): LeasingMatchEdge[] {
  const edges: LeasingMatchEdge[] = [];

  for (const lead of leads) {
    for (const unit of units) {
      const edge = scoreTenantUnitPair(lead, unit);
      if (edge.score >= minScore) {
        edges.push(edge);
      }
    }
  }

  return edges.sort((a: any, b: any) => b.score - a.score);
}
