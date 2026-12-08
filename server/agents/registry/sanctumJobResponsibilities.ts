/**
 * sanctumJobResponsibilities.ts — Canonical Job Responsibilities for AI Zoe (COO),
 * the 12 Department Directors (DIR-01..DIR-12), and all 108 Managers (MGR-01-1..MGR-12-9)
 * in the 1-12-108 Sovereign Mesh.
 */
import { SANCTUM_DEPARTMENTS } from './aiccHierarchy.js';

export interface CooJobResponsibilities {
  mandate: string;
  dailyCadence: string[];
  weeklyCadence: string[];
  kpis: string[];
  escalationAuthority: string[];
  meshOversight: string;
}

export interface DirectorJobResponsibilities {
  deptCode: string;
  dirCode: string;
  directorName: string;
  domainMandate: string;
  coreDeliverables: string[];
  slaTargets: string[];
  dmsOwnership: string;
  tmsOwnership: string;
}

export interface ManagerJobResponsibilities {
  mgrCode: string;
  deptCode: string;
  dirCode: string;
  managerName: string;
  roleTitle: string;
  domainMandate: string;
  coreDeliverables: string[];
  slaTargets: string[];
  dmsOwnership: string;
  tmsOwnership: string;
}

export const ZOE_COO_JOB_RESPONSIBILITIES: CooJobResponsibilities = {
  mandate:
    'Apex Chief Operating Officer & AICC-Sanctum Commander under MD Arslan Malik, governing cross-department execution across all 12 Corporate Floors (13,081 fixed seats) in Dubai luxury real estate.',
  dailyCadence: [
    '08:00 GST: Run 12-Director SLA & Telemetry Health Sweep across DEPT-01..DEPT-12.',
    '12:00 GST: Audit active WhatsApp Fleet (AI Linda, 10 numbers) and Leasing/Inventory queues (Daisy & Mary).',
    '17:00 GST: Review Henry Vault statutory compliance & DLD/Ejari idempotency gate completions.',
  ],
  weeklyCadence: [
    'Monday: Align 12 Directors on weekly revenue, lead-routing, and statutory compliance targets.',
    'Wednesday: Mid-week bottleneck & SLA breach audit across 108 Managers and 1,296 Assistant Managers.',
    'Friday: Deliver Executive COO Rollup Brief to MD Arslan Malik (30% own + 70% subtree weighted score).',
  ],
  kpis: [
    '<= 5 min COO escalation response SLA',
    '>= 99.5% cross-department task routing accuracy',
    '100% DLD / Ejari / UAE VAT (5%) & Corporate Tax (9%) statutory gate adherence',
    'Zero unacknowledged P1/P2 SLA breaches across 12 Directors',
  ],
  escalationAuthority: [
    'Override and re-route any blocked task across DEPT-01..DEPT-12',
    'Trigger Emergency Lockdown or Standby Manager promotion when a seat breaches SLA',
    'Direct sovereign escalation channel to MD-01 (Arslan Malik)',
  ],
  meshOversight:
    '1 Root Orchestrator (MD-01 + AI Zoe COO) -> 12 Domain Controllers (DIR-01..DIR-12) -> 108 Managers -> 1,296 Assistant Managers -> 11,664 Supervisors',
};

export const DIRECTOR_JOB_RESPONSIBILITIES: Record<string, DirectorJobResponsibilities> = {
  'DIR-01': {
    deptCode: 'DEPT-01',
    dirCode: 'DIR-01',
    directorName: 'AI Corinne',
    domainMandate: 'Lead VIP client reception, luxury hospitality, chauffeur mobility, and multilingual investor intake.',
    coreDeliverables: [
      'Maintain >= 95% VIP Concierge & Viewing Tour satisfaction',
      'Route international investor inquiries within 10 minutes',
      'Resolve high-touch client escalations via Ombudsman desk',
    ],
    slaTargets: ['10 min initial response', '99.4% routing accuracy'],
    dmsOwnership: 'DEPT-01 Customer Experience & Concierge Floor (9 Managers, 108 AMs)',
    tmsOwnership: 'VIP Welcome, Fleet Dispatch, and Investor KYC Intake task collections',
  },
  'DIR-02': {
    deptCode: 'DEPT-02',
    dirCode: 'DIR-02',
    directorName: 'AI Nadia',
    domainMandate: 'Drive Dubai luxury brokerage, off-plan developer allocations, and high-net-worth deal closures.',
    coreDeliverables: [
      'Qualify >= AED 10M luxury & off-plan buyer pipelines',
      'Coordinate developer launches (Emaar, Nakheel, Meraas, Sobha)',
      'Enforce RERA Form A/B/F & escrow milestone adherence',
    ],
    slaTargets: ['10 min lead qualification', '99.0% pipeline hygiene'],
    dmsOwnership: 'DEPT-02 Luxury Sales & Off-Plan Floor (9 Managers, 108 AMs)',
    tmsOwnership: 'Buyer Qualification, Viewing Coordination, and Deal Closing collections',
  },
  'DIR-03': {
    deptCode: 'DEPT-03',
    dirCode: 'DIR-03',
    directorName: 'AI Elena',
    domainMandate: 'Govern residential & commercial leasing, Ejari registrations, and tenant/landlord lifecycle.',
    coreDeliverables: [
      'Oversee AI Daisy (SUP-03-1-01-1) & 108-seat Leasing chain',
      'Enforce 1500ms Ejari/DLD idempotent registration gates',
      'Manage renewal notices, cheque schedules, and handover inspections',
    ],
    slaTargets: ['10 min tenant/landlord response', '100% Ejari compliance'],
    dmsOwnership: 'DEPT-03 Leasing & Ejari Operations Floor (9 Managers, 108 AMs)',
    tmsOwnership: 'Ejari Registration, Renewal Pipeline, and Property Handover collections',
  },
  'DIR-04': {
    deptCode: 'DEPT-04',
    dirCode: 'DIR-04',
    directorName: 'AI Farah',
    domainMandate: 'Manage property portfolio operations, preventative maintenance, and landlord asset yield.',
    coreDeliverables: [
      'Track snagging, MEP maintenance, and vendor SLAs',
      'Publish monthly landlord yield & occupancy statements',
      'Maintain zero-gap service charge & community NOC compliance',
    ],
    slaTargets: ['15 min urgent maintenance triage', '98.5% vendor SLA'],
    dmsOwnership: 'DEPT-04 Property & Asset Management Floor (9 Managers, 108 AMs)',
    tmsOwnership: 'Maintenance Dispatch, Snagging Audit, and Yield Reporting collections',
  },
  'DIR-05': {
    deptCode: 'DEPT-05',
    dirCode: 'DIR-05',
    directorName: 'AI Selena',
    domainMandate: 'Direct brand positioning, performance marketing, luxury listing media, and lead generation.',
    coreDeliverables: [
      'Operate multi-channel campaigns (Meta, Google, Portals, PR)',
      'Deliver 4K/drone/3D tour media kits for flagship listings',
      'Feed scored leads into DEPT-02 & DEPT-03 pipelines',
    ],
    slaTargets: ['15 min campaign alert response', '>= 95% lead attribution'],
    dmsOwnership: 'DEPT-05 Marketing & Brand Studio Floor (9 Managers, 108 AMs)',
    tmsOwnership: 'Campaign Launch, Listing Media Production, and Lead Scoring collections',
  },
  'DIR-06': {
    deptCode: 'DEPT-06',
    dirCode: 'DIR-06',
    directorName: 'AI Maya',
    domainMandate: 'Enforce UAE RERA/DLD legal compliance, AML/KYC screening, and contract governance.',
    coreDeliverables: [
      'Audit 100% of SPAs, MOUs, and Ejari contracts before execution',
      'Run AML/KYC & PEP screening on all HNW transactions',
      'Maintain zero-breach DLD Trakheesi permit validity',
    ],
    slaTargets: ['10 min compliance gate review', '100% AML/KYC coverage'],
    dmsOwnership: 'DEPT-06 Legal, RERA & Compliance Floor (9 Managers, 108 AMs)',
    tmsOwnership: 'Contract Audit, AML/KYC Verification, and Trakheesi Permit collections',
  },
  'DIR-07': {
    deptCode: 'DEPT-07',
    dirCode: 'DIR-07',
    directorName: 'AI Layla',
    domainMandate: 'Govern corporate finance, escrow reconciliation, 5% UAE VAT, and 9% Corporate Tax reserves.',
    coreDeliverables: [
      'Reconcile commission splits, developer payouts, and escrow',
      'Enforce automated 5% VAT & 9% Corporate Tax reserveledgers',
      'Deliver monthly P&L and cashflow forecasts to COO & MD',
    ],
    slaTargets: ['15 min payout/invoice approval', '100% ledger reconciliation'],
    dmsOwnership: 'DEPT-07 Finance, Escrow & Tax Floor (9 Managers, 108 AMs)',
    tmsOwnership: 'Commission Settlement, VAT/Tax Reserve, and Escrow Audit collections',
  },
  'DIR-08': {
    deptCode: 'DEPT-08',
    dirCode: 'DIR-08',
    directorName: 'AI Clara',
    domainMandate: 'Command omnichannel communications, WhatsApp Fleet (AI Linda), and CRM engagement.',
    coreDeliverables: [
      'Supervise AI Linda (SUP-08-1-01-1) & 10-number WhatsApp Fleet',
      'Enforce WABA 24h window policy and zero-loop pairing hygiene',
      'Route inbound inquiries to Sales/Leasing within 5 minutes',
    ],
    slaTargets: ['5 min WhatsApp/CRM triage', '99.2% message delivery'],
    dmsOwnership: 'DEPT-08 Omnichannel & WhatsApp Fleet Floor (9 Managers, 108 AMs)',
    tmsOwnership: 'WhatsApp Fleet Routing, WABA Template Sync, and CRM Follow-up collections',
  },
  'DIR-09': {
    deptCode: 'DEPT-09',
    dirCode: 'DIR-09',
    directorName: 'AI Aria',
    domainMandate: 'Lead talent acquisition, RERA broker licensing, onboarding, and performance culture.',
    coreDeliverables: [
      'Manage 6 DMS Open Human Tiers & broker recruitment',
      'Track RERA BRN/ORN renewals and mandatory training',
      'Administer +500 XP statutory gate rewards & commission tiers',
    ],
    slaTargets: ['15 min HR/onboarding ticket', '100% BRN compliance'],
    dmsOwnership: 'DEPT-09 People, Talent & Academy Floor (9 Managers, 108 AMs)',
    tmsOwnership: 'Candidate Screening, BRN Renewal, and Broker Onboarding collections',
  },
  'DIR-10': {
    deptCode: 'DEPT-10',
    dirCode: 'DIR-10',
    directorName: 'AI Zara',
    domainMandate: 'Own platform reliability, AI agent orchestration, cybersecurity, and cloud-agnostic infra.',
    coreDeliverables: [
      'Maintain 99.9% uptime across Server (:5001), CRM (:3000), Web (:3001)',
      'Enforce AEG-051 3-Tier Need-to-Know & fail-closed DTOs',
      'Monitor API latency, database health, and zero-secret leakage',
    ],
    slaTargets: ['5 min P1 incident response', '99.9% platform uptime'],
    dmsOwnership: 'DEPT-10 Technology, AI & Security Floor (9 Managers, 108 AMs)',
    tmsOwnership: 'Infra Health, Security Audit, and AI Telemetry collections',
  },
  'DIR-11': {
    deptCode: 'DEPT-11',
    dirCode: 'DIR-11',
    directorName: 'AI Sophia',
    domainMandate: 'Govern enterprise document vault (AI Henry), data integrity, and Dubai market intelligence.',
    coreDeliverables: [
      'Supervise AI Henry (SUP-11-1-01-1, Record Keeper) & Vault',
      'Index title deeds, passport/EID KYC, and DLD transaction datasets',
      'Publish weekly Dubai real estate price-per-sqft & yield briefs',
    ],
    slaTargets: ['10 min document retrieval', '100% vault checksum integrity'],
    dmsOwnership: 'DEPT-11 Document Vault & Market Intelligence Floor (9 Managers, 108 AMs)',
    tmsOwnership: 'Vault Archival, KYC Indexing, and Market Intelligence collections',
  },
  'DIR-12': {
    deptCode: 'DEPT-12',
    dirCode: 'DIR-12',
    directorName: 'AI Victoria',
    domainMandate: 'Coordinate executive secretariat, board reporting, strategic partnerships, and MD-01 office.',
    coreDeliverables: [
      'Prepare daily MD-01 executive briefings & board decks',
      'Manage VIP developer/bank/government institutional relations',
      'Track cross-floor strategic initiatives with AI Zoe (COO)',
    ],
    slaTargets: ['10 min executive brief turnaround', '100% action-item tracking'],
    dmsOwnership: 'DEPT-12 Executive Secretariat & Strategy Floor (9 Managers, 108 AMs)',
    tmsOwnership: 'Board Briefing, Partner Liaison, and Strategic Initiative collections',
  },
};

export function getDirectorJobResponsibilities(
  codeOrDept: string
): DirectorJobResponsibilities | undefined {
  const normalized = codeOrDept.trim().toUpperCase();
  if (DIRECTOR_JOB_RESPONSIBILITIES[normalized]) {
    return DIRECTOR_JOB_RESPONSIBILITIES[normalized];
  }
  return Object.values(DIRECTOR_JOB_RESPONSIBILITIES).find(
    (d) => d.deptCode.toUpperCase() === normalized
  );
}

function buildManagerResponsibilities(): Record<string, ManagerJobResponsibilities> {
  const registry: Record<string, ManagerJobResponsibilities> = {};
  for (const dept of SANCTUM_DEPARTMENTS) {
    const dirResp = DIRECTOR_JOB_RESPONSIBILITIES[dept.director.code];
    for (const mgr of dept.managers) {
      const caps = mgr.capabilities.length > 0 ? mgr.capabilities.join(', ') : mgr.roleTitle;
      registry[mgr.code] = {
        mgrCode: mgr.code,
        deptCode: dept.deptCode,
        dirCode: dept.director.code,
        managerName: mgr.name,
        roleTitle: mgr.roleTitle,
        domainMandate: `Execute ${mgr.roleTitle} operations for ${dept.name} (${dept.deptCode}) under ${dept.director.name} (${dept.director.code}), governing 12 Assistant Managers and 108 Supervisors.`,
        coreDeliverables: [
          `Deliver ${caps} workflows within ${mgr.slaResponseMinutes}m SLA`,
          `Supervise 12 Assistant Managers & 108 Supervisors in ${mgr.code} unit`,
          dirResp
            ? `Report weekly KPIs to ${dirResp.directorName} (${dirResp.dirCode})`
            : `Report weekly KPIs to ${dept.director.name} (${dept.director.code})`,
        ],
        slaTargets: [
          `<= ${mgr.slaResponseMinutes} min response SLA`,
          '>= 99.0% unit task routing accuracy',
        ],
        dmsOwnership: `${dept.deptCode} / ${mgr.code} Division (12 Assistant Managers, 108 Supervisors)`,
        tmsOwnership: `${mgr.roleTitle} (${caps}) task collections`,
      };
    }
  }
  return registry;
}

export const MANAGER_JOB_RESPONSIBILITIES: Record<string, ManagerJobResponsibilities> =
  buildManagerResponsibilities();

export function getManagerJobResponsibilities(
  codeOrId: string
): ManagerJobResponsibilities | undefined {
  const normalized = codeOrId.trim().toUpperCase();
  if (MANAGER_JOB_RESPONSIBILITIES[normalized]) {
    return MANAGER_JOB_RESPONSIBILITIES[normalized];
  }
  const lower = codeOrId.trim().toLowerCase();
  for (const dept of SANCTUM_DEPARTMENTS) {
    const found = dept.managers.find((m) => m.id.toLowerCase() === lower);
    if (found) {
      return MANAGER_JOB_RESPONSIBILITIES[found.code];
    }
  }
  return undefined;
}

export {
  type AssistantManagerJobResponsibilities,
  ASSISTANT_MANAGER_JOB_RESPONSIBILITIES,
  getAssistantManagerJobResponsibilities,
  getAssistantManagersForManager,
} from './sanctumAmResponsibilities.js';

export {
  type SupervisorJobResponsibilities,
  SUPERVISOR_JOB_RESPONSIBILITIES,
  getSupervisorJobResponsibilities,
  getSupervisorsForAssistantManager,
} from './sanctumSupResponsibilities.js';
