/**
 * daisyHierarchyAndTmsFormula.ts
 * White Caves Real Estate LLC — Complete Daisy Leasing Division Tree (AICC-Sanctum),
 * Open Human Job Positions (DMS / Careers), and Labeled TMS Leasing Task Collections.
 *
 * Reporting Chain:
 *   Managing Director (Arslan Malik)
 *     -> COO (AI Zoe, WC-COO-01)
 *       -> Director of Sales, Services & Operations (AI Clara, DIR-05, Locked DEPT-05)
 *         -> Residential Leasing Manager (AI Daisy, MGR-05-2 + Open Human Position)
 *           -> 12 Assistant Managers (AMGR-05-2-01 .. AMGR-05-2-12)
 *             -> 9 Supervisors per Assistant Manager = 108 Supervisors (SUP-05-2-01-1 .. SUP-05-2-12-9)
 *               -> 1 Team Leader (TL-05-2-01, AI Layla Field Team Leader)
 *                 -> 10 Leasing Agents (AGT-05-2-01 .. AGT-05-2-10, paired with 10 WhatsApp SIMs)
 */

import { CANONICAL_10_SIM_FLEET } from '../whatsapp/leasingSimOutreachFormula.js';
import type { OrgJobRole } from '../rbac/leasingRoleClearanceMatrix.js';

import type { SanctumSubordinateNode, AssistantManagerBranch, OpenHumanJobPosition, TmsLeasingTaskItem } from './daisyHierarchyTypes.js';
export type { SanctumSubordinateNode, AssistantManagerBranch, OpenHumanJobPosition, TmsLeasingTaskItem };
export { OPEN_HUMAN_LEASING_POSITIONS, TMS_LEASING_TASK_COLLECTIONS } from './daisyPositionsAndTasks.js';

const ASSISTANT_MANAGER_SPECS = [
  { num: '01', name: 'AI Amina Pacifica', focus: 'Pacifica & Pelham Cluster Leasing' },
  { num: '02', name: 'AI Sara Camelia', focus: 'Camelia & Centaury Cluster Leasing' },
  { num: '03', name: 'AI Huda Albizia', focus: 'Albizia & Amargo Cluster Leasing' },
  { num: '04', name: 'AI Rasha Basswood', focus: 'Basswood & Clivia Cluster Leasing' },
  { num: '05', name: 'AI Dina Vardon', focus: 'Vardon & Victoria Cluster Leasing' },
  { num: '06', name: 'AI Mona Zinnia', focus: 'Zinnia & Mimosa Cluster Leasing' },
  { num: '07', name: 'AI Nawal Juniper', focus: 'Juniper & Odora Cluster Leasing' },
  { num: '08', name: 'AI Karima Aster', focus: 'Aster & Avencia Cluster Leasing' },
  { num: '09', name: 'AI Samira Coursetia', focus: 'Coursetia & Claret Cluster Leasing' },
  { num: '10', name: 'AI Farida Janusia', focus: 'Janusia & Amazonia Cluster Leasing' },
  { num: '11', name: 'AI Zahra EjariDesk', focus: 'Ejari, DEWA & Tenancy Contract Execution' },
  { num: '12', name: 'AIMalak Renewals', focus: '90-Day RERA Renewals & Cheque Collection' },
];

const SUPERVISOR_FIRST_NAMES = ['Yasmin', 'Nadia', 'Leila', 'Salma', 'Rania', 'Dalia', 'Reem', 'Nour', 'Hana'];

const LEASING_AGENT_NAMES = [
  'AI Mariam Hunter-01',
  'AI Alia Hunter-02',
  'AI Bushra Hunter-03',
  'AI Jamila Hunter-04',
  'AI Khadija Hunter-05',
  'AI Latifa Hunter-06',
  'AI Maysa Hunter-07',
  'AINajwa Hunter-08',
  'AI Rawda Hunter-09',
  'AI Sawsan Hunter-10',
];

export function buildDaisyLeasingHierarchy() {
  const baseChain = ['md-arslan-malik', 'zoe', 'clara', 'daisy-leasing'];

  const assistantManagers: AssistantManagerBranch[] = ASSISTANT_MANAGER_SPECS.map((spec: any, idx: any) => {
    const amgrId = `amgr-05-2-${spec.num}`;
    const amgrCode = `AMGR-05-2-${spec.num}`;
    const cleanName = spec.name.replace('AIMalak', 'AI Malak');

    const supervisors: SanctumSubordinateNode[] = SUPERVISOR_FIRST_NAMES.map((firstName: any, sIdx: any) => {
      const supNum = sIdx + 1;
      const supId = `sup-05-2-${spec.num}-${supNum}`;
      return {
        id: supId,
        code: `SUP-05-2-${spec.num}-${supNum}`,
        name: `AI ${firstName} (${spec.focus.split(' ')[0]} S${supNum})`,
        gender: 'Female',
        role: 'SUPERVISOR',
        roleTitle: `Cluster Leasing Supervisor #${supNum} — ${spec.focus}`,
        departmentCode: 'DEPT-05',
        reportingToId: amgrId,
        reportingChain: [...baseChain, amgrId],
        clusterFocus: spec.focus,
      };
    });

    return {
      id: amgrId,
      code: amgrCode,
      name: cleanName,
      gender: 'Female',
      role: 'ASSISTANT_MANAGER',
      roleTitle: `Assistant Leasing Manager #${idx + 1} — ${spec.focus}`,
      departmentCode: 'DEPT-05',
      reportingToId: 'daisy-leasing',
      reportingChain: baseChain,
      clusterFocus: spec.focus,
      supervisors,
    };
  });

  const primarySupervisor = assistantManagers[0].supervisors[0];
  const teamLeader: SanctumSubordinateNode = {
    id: 'tl-05-2-01',
    code: 'TL-05-2-01',
    name: 'AI Layla DH2 Field Team Leader',
    gender: 'Female',
    role: 'TEAM_LEADER',
    roleTitle: 'DAMAC Hills 2 WhatsApp Outreach & Viewing Team Leader',
    departmentCode: 'DEPT-05',
    reportingToId: primarySupervisor.id,
    reportingChain: [...primarySupervisor.reportingChain, primarySupervisor.id],
    clusterFocus: 'All DAMAC Hills 2 Clusters (10-SIM Squad)',
  };

  const leasingAgents: SanctumSubordinateNode[] = LEASING_AGENT_NAMES.map((rawName: any, idx: any) => {
    const sim = CANONICAL_10_SIM_FLEET[idx];
    const clean = rawName.replace('AINajwa', 'AI Najwa');
    return {
      id: `agt-05-2-${String(idx + 1).padStart(2, '0')}`,
      code: `AGT-05-2-${String(idx + 1).padStart(2, '0')}`,
      name: clean,
      gender: 'Female',
      role: 'LEASING_AGENT',
      roleTitle:
        idx === 0
          ? 'Primary Master Follow-Up & MD Executive Support Agent'
          : `DAMAC Hills 2 WhatsApp Hunter & Viewing Agent #${idx + 1}`,
      departmentCode: 'DEPT-05',
      reportingToId: teamLeader.id,
      reportingChain: [...teamLeader.reportingChain, teamLeader.id],
      clusterFocus: 'DAMAC Hills 2 Residential Leasing',
      whatsappSim: sim?.phoneNumber,
    };
  });

  const totalSupervisors = assistantManagers.reduce((sum: any, a: any) => sum + a.supervisors.length, 0);

  return {
    managingDirector: {
      id: 'md-arslan-malik',
      name: 'Arslan Malik',
      role: 'MANAGING_DIRECTOR' as OrgJobRole,
      title: 'Founder & Managing Director (Only Human Employee Today — All Teams Report Here)',
    },
    coo: {
      id: 'zoe',
      code: 'WC-COO-01',
      name: 'AI Zoe',
      role: 'COO' as OrgJobRole,
      reportingToId: 'md-arslan-malik',
    },
    department: {
      deptCode: 'DEPT-05',
      name: 'Sales, Services & Operations (Locked Department #5)',
      director: {
        id: 'clara',
        code: 'DIR-05',
        name: 'AI Clara',
        role: 'DIRECTOR' as OrgJobRole,
        roleTitle: 'Director of Sales, Leasing & Brokerage Operations',
        reportingToId: 'zoe',
      },
      leasingManager: {
        id: 'daisy-leasing',
        code: 'MGR-05-2',
        name: 'AI Daisy Leasing',
        role: 'MANAGER' as OrgJobRole,
        roleTitle: 'Residential Leasing & Tenancy Manager',
        reportingToId: 'clara',
      },
    },
    counts: {
      assistantManagers: assistantManagers.length, // 12
      supervisors: totalSupervisors,               // 108 (12 x 9)
      teamLeaders: 1,
      leasingAgents: leasingAgents.length,         // 10
      totalDaisyDivisionNodes: 1 + assistantManagers.length + totalSupervisors + 1 + leasingAgents.length, // 132
    },
    assistantManagers,
    teamLeader,
    leasingAgents,
  };
}
