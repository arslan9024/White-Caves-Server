// server/services/governance/lifecycleSupervisionRegistry.fp.ts (Pure FP - AEG-046, <350 lines)

export type LifecycleDomain =
  | 'CAMPAIGN_OUTREACH'
  | 'LEAD_INTAKE'
  | 'INVENTORY_SYNDICATION'
  | 'DEAL_DLD_CLOSING'
  | 'FINANCE_PDC_VAT'
  | 'RERA_AML_COMPLIANCE'
  | 'EXECUTIVE_TELEMETRY';

export interface ChainOfCommand {
  zoeRef: 'zoe-coo';
  directorId: string;
  managerId: string;
  assistantManagerId: string;
  supervisorId: string;
  qaGate: 'nina';
}

export interface LifecycleSupervisorEntry {
  domain: LifecycleDomain;
  floor: number;
  departmentCode: string;
  supervisorName: string;
  status: 'ACTIVE' | 'RECOMMENDED';
  modules: readonly string[];
  chainOfCommand: ChainOfCommand;
}

export const LIFECYCLE_SUPERVISION_REGISTRY: readonly LifecycleSupervisorEntry[] = [
  {
    domain: 'CAMPAIGN_OUTREACH',
    floor: 2,
    departmentCode: 'DEPT-02',
    supervisorName: 'Linda',
    status: 'ACTIVE',
    modules: ['campaignStateMachine.fp.ts', 'dh2Diagnostics.service.ts', 'ninaFreeGreetingGenerator.ts'],
    chainOfCommand: {
      zoeRef: 'zoe-coo',
      directorId: 'DIR-02',
      managerId: 'MGR-02-1',
      assistantManagerId: 'AMGR-02-1-01',
      supervisorId: 'SUP-02-1-01-1',
      qaGate: 'nina',
    },
  },
  {
    domain: 'LEAD_INTAKE',
    floor: 6,
    departmentCode: 'DEPT-06',
    supervisorName: 'Daisy & Diana',
    status: 'ACTIVE',
    modules: ['leadLifecycle.fp.ts', 'leadLifecycle.service.ts'],
    chainOfCommand: {
      zoeRef: 'zoe-coo',
      directorId: 'DIR-06',
      managerId: 'MGR-06-1',
      assistantManagerId: 'AMGR-06-1-01',
      supervisorId: 'SUP-06-1-01-1',
      qaGate: 'nina',
    },
  },
  {
    domain: 'INVENTORY_SYNDICATION',
    floor: 7,
    departmentCode: 'DEPT-07',
    supervisorName: 'Mary',
    status: 'ACTIVE',
    modules: ['portalXmlFeed.fp.ts'],
    chainOfCommand: {
      zoeRef: 'zoe-coo',
      directorId: 'DIR-07',
      managerId: 'MGR-07-1',
      assistantManagerId: 'AMGR-07-1-01',
      supervisorId: 'SUP-07-1-01-1',
      qaGate: 'nina',
    },
  },
  {
    domain: 'DEAL_DLD_CLOSING',
    floor: 6,
    departmentCode: 'DEPT-06',
    supervisorName: 'Elena',
    status: 'RECOMMENDED',
    modules: ['dealLifecycle.fp.ts', 'dealOrchestrator.service.ts', 'dldPdfOverlay.service.ts'],
    chainOfCommand: {
      zoeRef: 'zoe-coo',
      directorId: 'DIR-06',
      managerId: 'MGR-06-2',
      assistantManagerId: 'AMGR-06-2-01',
      supervisorId: 'SUP-06-2-01-1',
      qaGate: 'nina',
    },
  },
  {
    domain: 'FINANCE_PDC_VAT',
    floor: 10,
    departmentCode: 'DEPT-10',
    supervisorName: 'Maya',
    status: 'RECOMMENDED',
    modules: ['pdcLedger.service.ts', 'vatInvoice.fp.ts'],
    chainOfCommand: {
      zoeRef: 'zoe-coo',
      directorId: 'DIR-10',
      managerId: 'MGR-10-1',
      assistantManagerId: 'AMGR-10-1-01',
      supervisorId: 'SUP-10-1-01-1',
      qaGate: 'nina',
    },
  },
  {
    domain: 'RERA_AML_COMPLIANCE',
    floor: 11,
    departmentCode: 'DEPT-11',
    supervisorName: 'Vera',
    status: 'RECOMMENDED',
    modules: ['reraRenewalMath.fp.ts', 'amlCompliance.service.ts'],
    chainOfCommand: {
      zoeRef: 'zoe-coo',
      directorId: 'DIR-11',
      managerId: 'MGR-11-1',
      assistantManagerId: 'AMGR-11-1-01',
      supervisorId: 'SUP-11-1-01-1',
      qaGate: 'nina',
    },
  },
  {
    domain: 'EXECUTIVE_TELEMETRY',
    floor: 12,
    departmentCode: 'DEPT-12',
    supervisorName: 'Iris',
    status: 'RECOMMENDED',
    modules: ['morningBriefing.scheduler.ts', 'aiGuardrail.fp.ts', 'tokenGovernor.service.ts'],
    chainOfCommand: {
      zoeRef: 'zoe-coo',
      directorId: 'DIR-12',
      managerId: 'MGR-12-1',
      assistantManagerId: 'AMGR-12-1-01',
      supervisorId: 'SUP-12-1-01-1',
      qaGate: 'nina',
    },
  },
];

export function getSupervisorForDomain(domain: LifecycleDomain): LifecycleSupervisorEntry | undefined {
  return LIFECYCLE_SUPERVISION_REGISTRY.find(entry => entry.domain === domain);
}

export function isValidChainOfCommand(chain: Partial<ChainOfCommand> | null | undefined): chain is ChainOfCommand {
  return Boolean(
    chain &&
      chain.zoeRef === 'zoe-coo' &&
      chain.directorId &&
      chain.managerId &&
      chain.assistantManagerId &&
      chain.supervisorId &&
      chain.qaGate === 'nina'
  );
}
