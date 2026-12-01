import type { OrgJobRole } from '../rbac/leasingRoleClearanceMatrix.js';

export interface SanctumSubordinateNode {
  id: string;
  code: string;
  name: string;
  gender: 'Female';
  role: OrgJobRole;
  roleTitle: string;
  departmentCode: 'DEPT-05';
  reportingToId: string;
  reportingChain: string[];
  clusterFocus: string;
  whatsappSim?: string;
}

export interface AssistantManagerBranch extends SanctumSubordinateNode {
  supervisors: SanctumSubordinateNode[];
}

export interface OpenHumanJobPosition {
  positionId: string;
  title: string;
  role: OrgJobRole;
  departmentCode: 'DEPT-05';
  departmentName: 'Sales, Services & Operations';
  reportsToId: string;
  reportsToTitle: string;
  openSlots: number;
  status: 'OPEN_FOR_HIRING';
  aiActingEmployeeId: string;
  aiActingEmployeeName: string;
  dmsDraggable: true;
  commissionSplit: string;
}

export interface TmsLeasingTaskItem {
  taskId: string;
  collectionId: string;
  title: string;
  stageOrder: number;
  departmentCode: string;
  assignedAiActorId: string;
  assignedAiActorName: string;
  assignedRole: OrgJobRole;
  reportingToId: string;
  humanFallbackActor: 'Arslan Malik (MD)';
  labels: string[];
  priority: 'P0_CRITICAL' | 'P1_HIGH';
}
