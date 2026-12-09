/**
 * Pure functional math & tree generator for the 5-tier 13,081-node AICC-Sanctum Mesh.
 * Formula: 1 ZOE -> 12 DIRECTOR -> 108 MANAGER (9/Dir) -> 1,296 AMGR (12/Mgr) -> 11,664 SUPERVISOR (9/AM)
 */

export type SanctumTierType = 'ZOE' | 'DIRECTOR' | 'MANAGER' | 'AMGR' | 'SUPERVISOR';
export type SanctumStatusType = 'ACTIVE' | 'DORMANT' | 'PAUSED';

export interface SanctumNodeSpec {
  nodeCode: string;
  name: string;
  tier: SanctumTierType;
  department: string;
  status: SanctumStatusType;
  boundTool: string | null;
  parentCode: string | null;
}

export const SANCTUM_DEPARTMENTS = [
  'Leasing',
  'Sales',
  'Marketing',
  'Legal/RERA',
  'Finance/PDC',
  'IT/Aegis',
  'HR',
  'Operations',
  'PropertyMgmt',
  'InvestorRelations',
  'Compliance/AML',
  'CustomerSuccess',
] as const;

export const SANCTUM_TIER_COUNTS = {
  ZOE: 1,
  DIRECTOR: 12,
  MANAGER: 108,
  AMGR: 1296,
  SUPERVISOR: 11664,
  TOTAL: 13081,
} as const;

const DEPARTMENT_TOOLS: Record<string, string> = {
  Leasing: 'leadDeduplicator.fp.ts',
  Sales: 'leadDeduplicator.fp.ts',
  Marketing: 'leadDeduplicator.fp.ts',
  'Legal/RERA': 'reraRenewalMath.fp.ts',
  'Finance/PDC': 'vatInvoice.fp.ts',
  'IT/Aegis': 'aiGuardrail.fp.ts',
  HR: 'sanctumRouter.fp.ts',
  Operations: 'dldPdfOverlay.service.ts',
  PropertyMgmt: 'reraRenewalMath.fp.ts',
  InvestorRelations: 'pdcLedger.service.ts',
  'Compliance/AML': 'dldPdfOverlay.service.ts',
  CustomerSuccess: 'leadDeduplicator.fp.ts',
};

const FRONTLINE_LEASING_NAMES: Record<string, string> = {
  'SUP-01-01-01-01': 'Linda (WhatsApp Concierge)',
  'SUP-01-01-01-02': 'Dina (DAMAC Hills 2 Specialist)',
  'SUP-01-01-01-03': 'Yamina (Renewal & Viewing Lead)',
};

const pad2 = (n: number): string => String(n).padStart(2, '0');

export function resolveInitialStatus(department: string, tier: SanctumTierType, nodeCode: string): SanctumStatusType {
  if (tier === 'ZOE') return 'ACTIVE';
  if (department === 'Leasing') {
    if (tier === 'DIRECTOR' || tier === 'MANAGER') return 'ACTIVE';
    if (tier === 'AMGR' && nodeCode.startsWith('AMGR-01-01-')) return 'ACTIVE';
    if (tier === 'SUPERVISOR' && nodeCode.startsWith('SUP-01-01-01-')) return 'ACTIVE';
  }
  return 'DORMANT';
}

export function generateSanctumMeshSpecs(): SanctumNodeSpec[] {
  const nodes: SanctumNodeSpec[] = [];

  nodes.push({
    nodeCode: 'ZOE-001',
    name: 'AI Zoe (COO)',
    tier: 'ZOE',
    department: 'Executive',
    status: 'ACTIVE',
    boundTool: null,
    parentCode: null,
  });

  for (let d = 1; d <= 12; d++) {
    const dept = SANCTUM_DEPARTMENTS[d - 1];
    const dirCode = `DIR-${pad2(d)}`;
    nodes.push({
      nodeCode: dirCode,
      name: `${dept} Director`,
      tier: 'DIRECTOR',
      department: dept,
      status: resolveInitialStatus(dept, 'DIRECTOR', dirCode),
      boundTool: null,
      parentCode: 'ZOE-001',
    });

    for (let m = 1; m <= 9; m++) {
      const mgrCode = `MGR-${pad2(d)}-${pad2(m)}`;
      nodes.push({
        nodeCode: mgrCode,
        name: `${dept} Manager ${m}`,
        tier: 'MANAGER',
        department: dept,
        status: resolveInitialStatus(dept, 'MANAGER', mgrCode),
        boundTool: null,
        parentCode: dirCode,
      });

      for (let a = 1; a <= 12; a++) {
        const amgrCode = `AMGR-${pad2(d)}-${pad2(m)}-${pad2(a)}`;
        nodes.push({
          nodeCode: amgrCode,
          name: `${dept} AMGR ${m}.${a}`,
          tier: 'AMGR',
          department: dept,
          status: resolveInitialStatus(dept, 'AMGR', amgrCode),
          boundTool: null,
          parentCode: mgrCode,
        });

        for (let s = 1; s <= 9; s++) {
          const supCode = `SUP-${pad2(d)}-${pad2(m)}-${pad2(a)}-${pad2(s)}`;
          nodes.push({
            nodeCode: supCode,
            name: FRONTLINE_LEASING_NAMES[supCode] ?? `${dept} Supervisor ${m}.${a}.${s}`,
            tier: 'SUPERVISOR',
            department: dept,
            status: resolveInitialStatus(dept, 'SUPERVISOR', supCode),
            boundTool: DEPARTMENT_TOOLS[dept] ?? 'leadDeduplicator.fp.ts',
            parentCode: amgrCode,
          });
        }
      }
    }
  }

  return nodes;
}
