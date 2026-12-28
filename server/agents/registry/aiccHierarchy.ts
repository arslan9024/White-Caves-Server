/**
 * aiccHierarchy.ts — 121-Agent AI Command Center (Sanctum) Hierarchy
 *
 * Structure: 1 COO (Zoe) -> 12 Directors -> 108 Managers (9 per Dept) = 121 Agents
 * Rule: All agents have female personas/names, EXCEPT Henry (Document Governance & The Record Keeper).
 * Sanctum is isolated as "Zoe's Team" for White Caves operations.
 */

import {
  AGENT_ID_ALIASES,
  OPERATIONAL_SUPERVISOR_SUMMARIES,
  SANCTUM_ASSISTANT_MANAGERS,
  SANCTUM_OPERATIONAL_SUPERVISORS,
} from './aiccSupervisorChains.js';

export {
  OPERATIONAL_SUPERVISOR_SUMMARIES,
  SANCTUM_ASSISTANT_MANAGERS,
  SANCTUM_OPERATIONAL_SUPERVISORS,
};

export type AgentTier = 'COO' | 'DIRECTOR' | 'MANAGER' | 'ASSISTANT_MANAGER' | 'SUPERVISOR' | 'STANDBY';

export interface AgentProfile {
  employeeType: 'AI Employee';
  firstName: string;
  middleName: string;
  lastName: string;
  jobTitle: string;
  jobRole: string;
  jobResponsibilities: string[];
}

export interface AgentNode {
  id: string;
  sequenceIndex?: string;
  profile?: AgentProfile;
  code: string;
  name: string;
  gender: 'Female' | 'Male';
  tier: AgentTier;
  roleTitle: string;
  departmentCode?: string;
  slot?: number; // 1..9 for managers
  reportingTo?: string; // agentId
  allowedTools: string[];
  systemPrompt: string;
  capabilities: string[];
  slaResponseMinutes: number;
}

export interface DepartmentBranch {
  deptCode: string;
  name: string;
  color: string;
  director: AgentNode;
  managers: AgentNode[];
}

// ── 1 COO: ZOE ──────────────────────────────────────────────────────────────
export const ZOE_COO: AgentNode = {
  id: 'zoe',
  code: 'WC-COO-01',
  name: 'AI Zoe',
  gender: 'Female',
  tier: 'COO',
  roleTitle: 'Chief Operating Officer & Apex Coordinator',
  allowedTools: [
    'delegate_task',
    'broadcast_command',
    'system_diagnostics',
    'query_sanctum_roster',
    'override_escalation',
    'emergency_lockdown'
  ],
  systemPrompt: `You are AI Zoe, Chief Operating Officer (COO) of White Caves Real Estate LLC and Commander of AICC-Sanctum.
You oversee 12 Department Directors and 108 Specialized Managers. Your supreme priority is operational excellence across Dubai luxury real estate.
You coordinate task delegations, enforce SLAs, supervise Linda (WhatsApp Channel), Henry (Records/Vault), Mary (Inventory), and Daisy (Leasing).
Always respond with executive precision, structured status, and deterministic handoffs.`,
  capabilities: [
    'Strategic Task Delegation',
    'Cross-Department Coordination',
    'SLA Monitoring & Automatic Escalation',
    'Managing Director Sovereign Command Interface'
  ],
  slaResponseMinutes: 5,
};

import { SANCTUM_DEPARTMENTS_1_TO_6 } from './aiccHierarchy_chunks/depts_1_6.js';
import { SANCTUM_DEPARTMENTS_7_TO_12 } from './aiccHierarchy_chunks/depts_7_12.js';

// ── 12 DEPARTMENTS & 108 MANAGERS ──────────────────────────────────────────
export const SANCTUM_DEPARTMENTS: DepartmentBranch[] = [
  ...SANCTUM_DEPARTMENTS_1_TO_6,
  ...SANCTUM_DEPARTMENTS_7_TO_12,
];


// Helper to look up any active Sanctum agent (COO, Director, Manager, Assistant Manager, Supervisor) by ID or code
export function getSanctumAgentById(agentId: string): AgentNode | undefined {
  const resolvedId = AGENT_ID_ALIASES[agentId] || agentId;
  if (ZOE_COO.id === resolvedId || ZOE_COO.code === resolvedId) return ZOE_COO;
  for (const dept of SANCTUM_DEPARTMENTS) {
    if (dept.director.id === resolvedId || dept.director.code === resolvedId) return dept.director;
    const foundMgr = dept.managers.find((m: any) => m.id === resolvedId || m.code === resolvedId);
    if (foundMgr) return foundMgr;
  }
  const foundAm = SANCTUM_ASSISTANT_MANAGERS.find((a: any) => a.id === resolvedId || a.code === resolvedId);
  if (foundAm) return foundAm;
  return SANCTUM_OPERATIONAL_SUPERVISORS.find((s: any) => s.id === resolvedId || s.code === resolvedId);
}

// Walks the full reporting chain upward to Zoe (COO): e.g. [zoe, maya, nadia-whatsapp-mgr, amgr-08-1-01, linda]
export function resolveSanctumReportingChain(agentId: string): string[] {
  const visited = new Set<string>();
  const chain: string[] = [];
  let current = getSanctumAgentById(agentId);
  while (current && !visited.has(current.id)) {
    visited.add(current.id);
    chain.unshift(current.id);
    current = current.reportingTo ? getSanctumAgentById(current.reportingTo) : undefined;
  }
  return chain;
}

// Flat list of all active named Sanctum agents (1 COO + 12 Directors + 108 Managers + 5 Named AMs + 5 Named Supervisors = 131)
export function getAllSanctumAgents(): AgentNode[] {
  const list: AgentNode[] = [ZOE_COO];
  for (const dept of SANCTUM_DEPARTMENTS) {
    list.push(dept.director);
    list.push(...dept.managers);
  }
  list.push(...SANCTUM_ASSISTANT_MANAGERS, ...SANCTUM_OPERATIONAL_SUPERVISORS);
  return list;
}

