/**
 * sanctumSupResponsibilities.ts — Canonical Job Responsibilities for all 11,664
 * Operational Supervisors (SUP-01-1-01-1..SUP-12-9-12-9, 9 per Assistant Manager
 * across 1,296 Assistant Managers) in the 1-12-108 Sovereign Mesh.
 * Standard: AEG-042 (< 350 lines)
 */
import { SANCTUM_DEPARTMENTS } from './aiccHierarchy.js';
import { getAssistantManagerJobResponsibilities } from './sanctumAmResponsibilities.js';

export interface SupervisorJobResponsibilities {
  supCode: string;
  amgrCode: string;
  mgrCode: string;
  deptCode: string;
  dirCode: string;
  slot: number;
  amSlot: number;
  supervisorName: string;
  domainMandate: string;
  coreDeliverables: string[];
  slaTargets: string[];
  dmsOwnership: string;
  tmsOwnership: string;
}

const NAMED_SUP_OVERRIDES: Record<string, string> = {
  'SUP-02-6-01-1': 'AI Diana',
  'SUP-05-2-01-1': 'AI Daisy',
  'SUP-06-1-01-1': 'AI Mary',
  'SUP-08-1-01-1': 'AI Linda',
  'SUP-11-1-01-1': 'AI Henry',
  'SUP-12-1-01-1': 'AI Mary Wilkes',
};

function buildSupervisorResponsibilities(): Record<string, SupervisorJobResponsibilities> {
  const registry: Record<string, SupervisorJobResponsibilities> = {};

  for (const dept of SANCTUM_DEPARTMENTS) {
    const dd = dept.deptCode.replace('DEPT-', '').padStart(2, '0');
    for (const mgr of dept.managers) {
      const caps = mgr.capabilities.length > 0 ? mgr.capabilities.join(', ') : mgr.roleTitle;
      const mgrShort = mgr.name.replace(/^AI\s+/i, '').split(' ')[0];

      for (let amSlot = 1; amSlot <= 12; amSlot++) {
        const aa = String(amSlot).padStart(2, '0');
        const amgrCode = `AMGR-${dd}-${mgr.slot}-${aa}`;
        const amName =
          getAssistantManagerJobResponsibilities(amgrCode)?.assistantManagerName ??
          `AI ${mgrShort} Unit-${aa}`;

        for (let slot = 1; slot <= 9; slot++) {
          const supCode = `SUP-${dd}-${mgr.slot}-${aa}-${slot}`;
          const supervisorName =
            NAMED_SUP_OVERRIDES[supCode] ?? `AI ${mgrShort} Sup-${aa}-${slot}`;

          registry[supCode] = {
            supCode,
            amgrCode,
            mgrCode: mgr.code,
            deptCode: dept.deptCode,
            dirCode: dept.director.code,
            slot,
            amSlot,
            supervisorName,
            domainMandate: `Execute ${mgr.roleTitle} (Unit ${aa}, Squad ${slot}) operations for ${dept.name} (${dept.deptCode}) under ${amName} (${amgrCode}), ${mgr.name} (${mgr.code}), and ${dept.director.name} (${dept.director.code}).`,
            coreDeliverables: [
              `Execute ${caps} squad tasks (${supCode}) within ${mgr.slaResponseMinutes}m SLA`,
              `Report daily DMS/TMS squad telemetry to ${amName} (${amgrCode})`,
              `Maintain zero-gap statutory & quality gate adherence under ${dept.director.name} (${dept.director.code})`,
            ],
            slaTargets: [
              `<= ${mgr.slaResponseMinutes} min squad response SLA`,
              '>= 99.0% squad task completion accuracy',
            ],
            dmsOwnership: `${dept.deptCode} / ${mgr.code} / ${amgrCode} / ${supCode} Squad`,
            tmsOwnership: `${mgr.roleTitle} Unit-${aa} Squad-${slot} (${caps}) task collections`,
          };
        }
      }
    }
  }

  return registry;
}

export const SUPERVISOR_JOB_RESPONSIBILITIES: Record<string, SupervisorJobResponsibilities> =
  buildSupervisorResponsibilities();

export function getSupervisorJobResponsibilities(
  codeOrId: string
): SupervisorJobResponsibilities | undefined {
  const normalized = codeOrId.trim().toUpperCase();
  return SUPERVISOR_JOB_RESPONSIBILITIES[normalized];
}

export function getSupervisorsForAssistantManager(
  deptCode: string,
  mgrSlot: number,
  amSlot: number
): SupervisorJobResponsibilities[] {
  const dd = deptCode.replace('DEPT-', '').padStart(2, '0');
  const aa = String(amSlot).padStart(2, '0');
  return Array.from({ length: 9 }, (_, idx) => {
    const supCode = `SUP-${dd}-${mgrSlot}-${aa}-${idx + 1}`;
    return SUPERVISOR_JOB_RESPONSIBILITIES[supCode];
  }).filter((item): item is SupervisorJobResponsibilities => Boolean(item));
}
