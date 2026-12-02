/**
 * MESH TOPOLOGY 1-12-108 Repeating Fractal Matrix & Hierarchy Codec (Pure FP)
 * Zero side effects, deterministic hierarchy validation & rollups.
 */

export interface HierarchySeat {
  readonly code: string;
  readonly title: string;
  readonly tier: 'MD' | 'DIRECTOR' | 'MANAGER' | 'ASSISTANT_MANAGER' | 'SUPERVISOR';
  readonly departmentNumber?: number;
  readonly divisionNumber?: number;
}

export const MESH_TOPOLOGY_LIMITS = {
  MD_SEATS: 1,
  DIRECTORS: 12,
  MANAGERS_PER_DIR: 9,
  TOTAL_MANAGERS: 108,
  ASSISTANT_MANAGERS_PER_MGR: 12,
  TOTAL_ASSISTANT_MANAGERS: 1296,
  SUPERVISORS_PER_AM: 9,
  TOTAL_SUPERVISORS: 11664,
  MAX_FRACTAL_SEATS: 13081,
} as const;

export const DEPARTMENTS_12: ReadonlyArray<{ id: number; name: string; slug: string }> = [
  { id: 1, name: 'Executive Leadership & Governance', slug: 'governance' },
  { id: 2, name: 'Leasing & Property Management', slug: 'leasing' },
  { id: 3, name: 'Sales & Capital Investments', slug: 'sales' },
  { id: 4, name: 'Marketing, Media & Brand Studio', slug: 'marketing' },
  { id: 5, name: 'Operations & Business Infrastructure', slug: 'operations' },
  { id: 6, name: 'Finance, Accounting & VAT', slug: 'finance' },
  { id: 7, name: 'Legal, Compliance & DLD Regulatory', slug: 'legal' },
  { id: 8, name: 'Human Resources & Talent Sanctum', slug: 'hr' },
  { id: 9, name: 'AI Engineering & Technology Labs', slug: 'tech' },
  { id: 10, name: 'Customer Experience & Concierge', slug: 'concierge' },
  { id: 11, name: 'Asset Management & Valuation', slug: 'assets' },
  { id: 12, name: 'Security, Risk & Audit Assurance', slug: 'security' },
];

/**
 * Validates a hierarchy node according to the 1-12-108 stop-boundary rules.
 */
export function validateHierarchyNode(node: HierarchySeat): { valid: boolean; reason?: string } {
  if (!node.code) return { valid: false, reason: 'Seat code is missing' };

  if (node.tier === 'MD') {
    return node.code === 'MD-01'
      ? { valid: true }
      : { valid: false, reason: 'MD apex must be MD-01' };
  }

  if (node.tier === 'DIRECTOR') {
    const dept = node.departmentNumber ?? 0;
    if (dept < 1 || dept > 12) {
      return { valid: false, reason: 'Director department must be between 1 and 12' };
    }
    return { valid: true };
  }

  return { valid: true };
}

/**
 * Calculates weighted MESH TOPOLOGY rollup score: 30% individual contribution + 70% subtree rollup.
 */
export function calculateWeightedRollupScore(
  individualScore: number,
  subtreeAverageScore: number
): number {
  const boundedOwn = Math.max(0, Math.min(100, individualScore));
  const boundedSub = Math.max(0, Math.min(100, subtreeAverageScore));
  return Number((0.3 * boundedOwn + 0.7 * boundedSub).toFixed(2));
}
