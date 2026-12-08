/**
 * sanctumAmResponsibilities.ts — Canonical Job Responsibilities for all 1,296
 * Assistant Managers (AMGR-01-1-01..AMGR-12-9-12, 12 per Manager across 108 Managers)
 * in the 1-12-108 Sovereign Mesh.
 * Standard: AEG-042 (< 350 lines)
 */
import { SANCTUM_DEPARTMENTS } from './aiccHierarchy.js';

export interface AssistantManagerJobResponsibilities {
  amgrCode: string;
  mgrCode: string;
  deptCode: string;
  dirCode: string;
  slot: number;
  assistantManagerName: string;
  domainMandate: string;
  coreDeliverables: string[];
  slaTargets: string[];
  dmsOwnership: string;
  tmsOwnership: string;
}

const NAMED_AM_OVERRIDES: Record<string, string> = {
  'AMGR-02-6-01': 'AI Rania Campaigns',
  'AMGR-05-2-01': 'AI Amina Leasing',
  'AMGR-06-1-01': 'AI Farah Inventory',
  'AMGR-08-1-01': 'AI Samira WhatsApp',
  'AMGR-11-1-01': 'AI Dalia Compliance',
  'AMGR-12-1-01': 'AI Ada Architecture',
};

function buildAssistantManagerResponsibilities(): Record<string, AssistantManagerJobResponsibilities> {
  const registry: Record<string, AssistantManagerJobResponsibilities> = {};

  for (const dept of SANCTUM_DEPARTMENTS) {
    const dd = dept.deptCode.replace('DEPT-', '').padStart(2, '0');
    for (const mgr of dept.managers) {
      const caps = mgr.capabilities.length > 0 ? mgr.capabilities.join(', ') : mgr.roleTitle;
      const mgrShort = mgr.name.replace(/^AI\s+/i, '').split(' ')[0];

      for (let slot = 1; slot <= 12; slot++) {
        const aa = String(slot).padStart(2, '0');
        const amgrCode = `AMGR-${dd}-${mgr.slot}-${aa}`;
        const assistantManagerName =
          NAMED_AM_OVERRIDES[amgrCode] ?? `AI ${mgrShort} Unit-${aa}`;

        registry[amgrCode] = {
          amgrCode,
          mgrCode: mgr.code,
          deptCode: dept.deptCode,
          dirCode: dept.director.code,
          slot,
          assistantManagerName,
          domainMandate: `Execute ${mgr.roleTitle} (Unit ${aa}) operations for ${dept.name} (${dept.deptCode}) under ${mgr.name} (${mgr.code}) and ${dept.director.name} (${dept.director.code}), supervising 9 Operational Supervisors.`,
          coreDeliverables: [
            `Coordinate 9 Supervisors (SUP-${dd}-${mgr.slot}-${aa}-1..9) on ${caps} workflows`,
            `Maintain <= ${mgr.slaResponseMinutes} min unit escalation SLA under ${mgr.code}`,
            `Sync daily DMS/TMS execution telemetry to ${mgr.name} (${mgr.code})`,
          ],
          slaTargets: [
            `<= ${mgr.slaResponseMinutes} min unit response SLA`,
            '>= 99.0% supervisor task routing accuracy',
          ],
          dmsOwnership: `${dept.deptCode} / ${mgr.code} / ${amgrCode} Unit (9 Supervisors)`,
          tmsOwnership: `${mgr.roleTitle} Unit-${aa} (${caps}) task collections`,
        };
      }
    }
  }

  return registry;
}

export const ASSISTANT_MANAGER_JOB_RESPONSIBILITIES: Record<
  string,
  AssistantManagerJobResponsibilities
> = buildAssistantManagerResponsibilities();

export function getAssistantManagerJobResponsibilities(
  codeOrId: string
): AssistantManagerJobResponsibilities | undefined {
  const normalized = codeOrId.trim().toUpperCase();
  return ASSISTANT_MANAGER_JOB_RESPONSIBILITIES[normalized];
}

export function getAssistantManagersForManager(deptCode: string, mgrSlot: number) {
  const dd = deptCode.replace('DEPT-', '').padStart(2, '0');
  return Array.from({ length: 12 }, (_, idx) => {
    const amgrCode = `AMGR-${dd}-${mgrSlot}-${String(idx + 1).padStart(2, '0')}`;
    const amResp = getAssistantManagerJobResponsibilities(amgrCode) ?? null;
    return {
      code: amgrCode,
      name: amResp?.assistantManagerName ?? amgrCode,
      slot: idx + 1,
      jobResponsibilities: amResp,
    };
  });
}
