/**
 * Pure FP Organizational Hierarchy Validator (Levels 0–4) & 12 Locked Departments
 * AEGIS V6.0 (AEG-042 < 350 lines, AEG-046 pure FP business logic)
 */

export type OrgRole =
  | 'MANAGING_DIRECTOR'
  | 'DEPARTMENT_DIRECTOR'
  | 'MANAGER'
  | 'ASSISTANT_MANAGER'
  | 'SUPERVISOR';

export const ORG_LEVEL_BY_ROLE: Record<OrgRole, number> = {
  MANAGING_DIRECTOR: 0,
  DEPARTMENT_DIRECTOR: 1,
  MANAGER: 2,
  ASSISTANT_MANAGER: 3,
  SUPERVISOR: 4,
};

export interface OrgNodeInput {
  readonly id?: string;
  readonly code: string;
  readonly role: OrgRole;
  readonly level: number;
  readonly departmentId: string | null;
  readonly managerId: string | null;
}

export interface HierarchyValidationResult {
  readonly valid: boolean;
  readonly reason?: string;
}

export interface LockedDepartmentDef {
  readonly slot: number;
  readonly code: string;
  readonly slug: string;
  readonly name: string;
  readonly nameAr: string;
  readonly description: string;
  readonly isLocked: true;
}

export const LOCKED_DEPARTMENTS_12: ReadonlyArray<LockedDepartmentDef> = [
  { slot: 1, code: 'DEPT-01', slug: 'customer_experience', name: 'Customer Experience, Concierge & Hospitality', nameAr: 'تجربة العملاء والكونسيرج والضيافة', description: 'VIP client welcoming, 5-star concierge, multi-lingual reception, and frontline luxury hospitality.', isLocked: true },
  { slot: 2, code: 'DEPT-02', slug: 'marketing_branding', name: 'Marketing, Branding & Digital Acquisition', nameAr: 'التسويق والعلامة التجارية والاستحواذ الرقمي', description: 'Omnichannel lead acquisition, luxury brand identity, portal syndication (Bayut/PropertyFinder), and paid campaigns.', isLocked: true },
  { slot: 3, code: 'DEPT-03', slug: 'human_resources', name: 'Human Resources, Performance & Recruiting', nameAr: 'الموارد البشرية والأداء والتوظيف', description: 'Talent acquisition, broker performance KPIs, RERA broker licensing onboarding, and organizational culture.', isLocked: true },
  { slot: 4, code: 'DEPT-04', slug: 'technology_systems', name: 'Technology, Systems & Digital Infrastructure', nameAr: 'التكنولوجيا والأنظمة والبنية التحتية الرقمية', description: 'Core CRM software engineering, cloud infrastructure, AI automation pipelines, and API gateway security.', isLocked: true },
  { slot: 5, code: 'DEPT-05', slug: 'sales_operations', name: 'Sales, Services & Operations', nameAr: 'المبيعات والخدمات والعمليات', description: 'Primary and secondary luxury real estate sales, client advisory services, and active deal closing operations.', isLocked: true },
  { slot: 6, code: 'DEPT-06', slug: 'inventory_portfolio', name: 'Inventory, Portfolio & Asset Management', nameAr: 'المخزون والمحافظ وإدارة الأصول', description: 'Master property inventory catalog, landlord portfolio custody, developer unit allocation, and asset preservation.', isLocked: true },
  { slot: 7, code: 'DEPT-07', slug: 'partnerships_growth', name: 'Partnerships, Alliances & Capital Growth', nameAr: 'الشراكات والتحالفات ونمو رأس المال', description: 'Tier-1 master developer alliances (Emaar, Nakheel, Sobha), family office relations, institutional JV capital, and global investor corridors.', isLocked: true },
  { slot: 8, code: 'DEPT-08', slug: 'media_public_relations', name: 'Media, Public Relations & Communications', nameAr: 'الإعلام والعلاقات العامة والاتصالات', description: 'Executive press releases, luxury architectural media studio, public relations broadcasts, and corporate reputation management.', isLocked: true },
  { slot: 9, code: 'DEPT-09', slug: 'research_analytics', name: 'Research, Analytics & Market Intelligence', nameAr: 'الأبحاث والتحليلات وذكاء السوق', description: 'Dubai Land Department macroeconomic transaction indexing, price appreciation forecasting, and real estate data science.', isLocked: true },
  { slot: 10, code: 'DEPT-10', slug: 'accounting_finance', name: 'Accounting, Finance & Tax', nameAr: 'المحاسبة والمالية والضرائب', description: 'UAE FTA VAT 5%, Corporate Tax 9%, broker commission ledger, escrow account reconciliations, and P&L financial audits.', isLocked: true },
  { slot: 11, code: 'DEPT-11', slug: 'legal_compliance', name: 'Legal, Compliance & Audit', nameAr: 'الشؤون القانونية والامتثال والتدقيق', description: 'DLD/RERA statutory compliance, Trakheesi permits, Anti-Money Laundering (goAML/KYC), and corporate contract governance.', isLocked: true },
  { slot: 12, code: 'DEPT-12', slug: 'executive_governance', name: 'Executive, Governance & Strategy', nameAr: 'القيادة التنفيذية والحوكمة والاستراتيجية', description: 'Board of Directors governance, strategic enterprise roadmap execution, M&A operations, and sovereign company policy.', isLocked: true },
];

/**
 * Validates a single node's role-to-level mapping and root/department invariants.
 */
export function validateOrgNode(node: OrgNodeInput): HierarchyValidationResult {
  const expectedLevel = ORG_LEVEL_BY_ROLE[node.role];
  if (expectedLevel === undefined) {
    return { valid: false, reason: `Unknown role: ${String(node.role)}` };
  }
  if (node.level !== expectedLevel) {
    return {
      valid: false,
      reason: `Role ${node.role} must have level ${expectedLevel}, got ${node.level}`,
    };
  }
  if (node.level === 0) {
    if (node.managerId !== null) {
      return { valid: false, reason: 'Level 0 Managing Director cannot have a managerId' };
    }
    if (node.departmentId !== null) {
      return { valid: false, reason: 'Level 0 Managing Director cannot belong to a department' };
    }
    return { valid: true };
  }
  if (!node.managerId) {
    return { valid: false, reason: `Level ${node.level} (${node.role}) must have a managerId` };
  }
  if (!node.departmentId) {
    return { valid: false, reason: `Level ${node.level} (${node.role}) must belong to a department` };
  }
  return { valid: true };
}

/**
 * Validates a parent -> child reporting link (zero level gaps, same department for Levels 1-4).
 */
export function validateReportingLink(
  child: OrgNodeInput,
  parent: OrgNodeInput | null,
): HierarchyValidationResult {
  const nodeCheck = validateOrgNode(child);
  if (!nodeCheck.valid) return nodeCheck;

  if (child.level === 0) {
    return parent === null
      ? { valid: true }
      : { valid: false, reason: 'Level 0 Managing Director cannot report to a parent' };
  }

  if (!parent) {
    return { valid: false, reason: `Level ${child.level} requires a parent node` };
  }

  if (child.level !== parent.level + 1) {
    return {
      valid: false,
      reason: `Level gap violation: child level ${child.level} cannot report to parent level ${parent.level}`,
    };
  }

  if (child.level >= 2 && child.departmentId !== parent.departmentId) {
    return {
      valid: false,
      reason: `Cross-department reporting violation: child (${child.departmentId}) !== parent (${parent.departmentId})`,
    };
  }

  return { valid: true };
}

/**
 * Validates that there is at most one Level 0 Managing Director in a collection.
 */
export function validateSingleManagingDirector(nodes: ReadonlyArray<OrgNodeInput>): HierarchyValidationResult {
  const mds = nodes.filter((n) => n.level === 0 || n.role === 'MANAGING_DIRECTOR');
  if (mds.length > 1) {
    return { valid: false, reason: `Expected at most 1 Level 0 Managing Director, found ${mds.length}` };
  }
  return { valid: true };
}
