/**
 * sanctum.ts — AICC-Sanctum Agent Hierarchy Routes
 *
 * Exposes the 1-12-108 Sanctum agent tree and task delegation engine.
 *
 * Routes:
 *   GET  /api/sanctum/health          — Hierarchy health & topology summary
 *   GET  /api/sanctum/agents          — All 121 agents (flat list)
 *   GET  /api/sanctum/agents/:id      — Single agent by id
 *   GET  /api/sanctum/departments     — Full 12-department tree
 *   POST /api/sanctum/delegate        — Execute a task delegation chain
 *   POST /api/sanctum/bridge/mary     — Quick-bridge to Mary Inventory
 *   POST /api/sanctum/bridge/daisy    — Quick-bridge to Daisy Leasing
 *   POST /api/sanctum/bridge/henry    — Quick-bridge to Henry Vault
 *   POST /api/sanctum/bridge/linda    — Quick-bridge to Linda Channel
 */

import { Router, Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import {
  getAllSanctumAgents,
  getSanctumAgentById,
  OPERATIONAL_SUPERVISOR_SUMMARIES,
  SANCTUM_DEPARTMENTS,
  ZOE_COO,
} from '../agents/registry/aiccHierarchy.js';
import sanctumManagersRouter from './sanctumManagers.js';
import {
  agentRunner,
  TaskDelegationRequest,
} from '../agents/engine/AgentRunner.js';
import {
  getAssistantManagerJobResponsibilities,
  getAssistantManagersForManager,
  getSupervisorJobResponsibilities,
  getDirectorJobResponsibilities,
  getManagerJobResponsibilities,
  ZOE_COO_JOB_RESPONSIBILITIES,
} from '../agents/registry/sanctumJobResponsibilities.js';

const router = Router();

// ── GET /api/sanctum/health ──────────────────────────────────────────────────
router.get('/health', (_req: Request, res: Response) => {
  const allAgents = getAllSanctumAgents();
  const directors = SANCTUM_DEPARTMENTS.map((d: any) => ({
    code: d.deptCode,
    name: d.name,
    color: d.color,
    director: d.director.name,
    managerCount: d.managers.length,
  }));

  res.json({
    status: 'OPERATIONAL',
    topology: '1-12-108',
    coo: ZOE_COO.name,
    totalAgents: allAgents.length,
    departments: directors.length,
    timestamp: new Date().toISOString(),
  });
});

// ── GET /api/sanctum/agents ──────────────────────────────────────────────────
router.get('/agents', (_req: Request, res: Response) => {
  const agents = getAllSanctumAgents().map((a: any) => ({
    id: a.id,
    code: a.code,
    name: a.name,
    gender: a.gender,
    tier: a.tier,
    roleTitle: a.roleTitle,
    departmentCode: a.departmentCode ?? null,
    reportingTo: a.reportingTo ?? null,
    slot: a.slot ?? null,
    capabilities: a.capabilities,
    slaResponseMinutes: a.slaResponseMinutes,
    allowedTools: a.allowedTools,
  }));

  res.json({ agents, total: agents.length });
});

// ── GET /api/sanctum/agents/:id ──────────────────────────────────────────────
router.get('/agents/:id', (req: Request, res: Response) => {
  const agentId = String(req.params.id);
  const agent = getSanctumAgentById(agentId);
  if (!agent) {
    const amResp = getAssistantManagerJobResponsibilities(agentId);
    if (amResp) {
      return res.json({
        agent: {
          id: amResp.amgrCode,
          code: amResp.amgrCode,
          name: amResp.assistantManagerName,
          tier: 'ASSISTANT_MANAGER',
          departmentCode: amResp.deptCode,
          reportingTo: amResp.mgrCode,
          jobResponsibilities: amResp,
        },
      });
    }
    const supResp = getSupervisorJobResponsibilities(agentId);
    if (supResp) {
      return res.json({
        agent: {
          id: supResp.supCode,
          code: supResp.supCode,
          name: supResp.supervisorName,
          tier: 'SUPERVISOR',
          departmentCode: supResp.deptCode,
          reportingTo: supResp.amgrCode,
          jobResponsibilities: supResp,
        },
      });
    }
    return res.status(404).json({ error: `Agent '${agentId}' not found in Sanctum Hierarchy.` });
  }
  const jobResponsibilities = agent.id === 'zoe' ? ZOE_COO_JOB_RESPONSIBILITIES
    : agent.tier === 'DIRECTOR' ? getDirectorJobResponsibilities(agent.code) ?? null
    : agent.tier === 'MANAGER' ? getManagerJobResponsibilities(agent.code) ?? null
    : agent.tier === 'ASSISTANT_MANAGER' ? getAssistantManagerJobResponsibilities(agent.code) ?? null
    : agent.tier === 'SUPERVISOR' ? getSupervisorJobResponsibilities(agent.code) ?? null
    : null;
  return res.json({ agent: { ...agent, jobResponsibilities } });
});

// ── GET /api/sanctum/departments ─────────────────────────────────────────────
router.get('/departments', (_req: Request, res: Response) => {
  const tree = SANCTUM_DEPARTMENTS.map((dept: any) => ({
    deptCode: dept.deptCode,
    name: dept.name,
    color: dept.color,
    director: {
      id: dept.director.id,
      code: dept.director.code,
      name: dept.director.name,
      roleTitle: dept.director.roleTitle,
      slaResponseMinutes: dept.director.slaResponseMinutes,
      jobResponsibilities: getDirectorJobResponsibilities(dept.director.code) ?? null,
    },
    managers: dept.managers.map((m: any) => ({
      id: m.id,
      code: m.code,
      name: m.name,
      roleTitle: m.roleTitle,
      slot: m.slot,
      capabilities: m.capabilities,
      jobResponsibilities: getManagerJobResponsibilities(m.code) ?? null,
      assistantManagers: getAssistantManagersForManager(dept.deptCode, m.slot),
    })),
  }));

  res.json({
    coo: {
      id: ZOE_COO.id,
      name: ZOE_COO.name,
      roleTitle: ZOE_COO.roleTitle,
      jobResponsibilities: ZOE_COO_JOB_RESPONSIBILITIES,
    },
    departments: tree,
  });
});

// ── POST /api/sanctum/delegate ───────────────────────────────────────────────
router.post('/delegate', async (req: Request, res: Response) => {
  const { targetAgentId, taskType, payload, priority, initiatorAgentId } = req.body as Partial<TaskDelegationRequest>;

  if (!targetAgentId || !taskType || !payload) {
    return res.status(400).json({
      error: 'Missing required fields: targetAgentId, taskType, payload',
    });
  }

  const request: TaskDelegationRequest = {
    taskId: uuidv4(),
    initiatorAgentId: initiatorAgentId ?? 'zoe',
    targetAgentId,
    taskType,
    payload,
    priority: priority ?? 'MEDIUM',
  };

  try {
    const result = await agentRunner.executeTask(request);
    return res.json(result);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return res.status(500).json({ error: msg });
  }
});

// ── GET /api/sanctum/supervisors (Full Zoe -> Dir -> Mgr -> AM -> Supervisor Chains) ─
router.get('/supervisors', (_req: Request, res: Response) => {
  res.json({
    topology: 'MD -> COO (Zoe) -> 12 Directors -> 108 Managers -> 1,296 Assistant Managers -> 11,664 Supervisors',
    supervisors: OPERATIONAL_SUPERVISOR_SUMMARIES.map((s) => ({
      ...s,
      jobResponsibilities: getSupervisorJobResponsibilities(s.supervisor.code) ?? null,
    })),
    totalOperationalSupervisors: OPERATIONAL_SUPERVISOR_SUMMARIES.length,
  });
});

// ── POST /api/sanctum/bridge/:agentId (Diana / Mary / Daisy / Henry / Linda) ─
router.post('/bridge/:agentId', async (req: Request, res: Response) => {
  const agentId = String(req.params.agentId);
  const validBridges = ['diana-email', 'mary-inventory', 'daisy-leasing', 'henry', 'linda'];

  if (!validBridges.includes(agentId)) {
    return res.status(400).json({
      error: `Invalid bridge target '${agentId}'. Valid targets: ${validBridges.join(', ')}`,
    });
  }

  const { taskType = 'bridge_handoff', payload = {}, priority = 'HIGH' } = req.body as {
    taskType?: string;
    payload?: Record<string, unknown>;
    priority?: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  };

  const request: TaskDelegationRequest = {
    taskId: uuidv4(),
    initiatorAgentId: 'linda',
    targetAgentId: agentId,
    taskType,
    payload,
    priority,
  };

  try {
    const result = await agentRunner.executeTask(request);
    return res.json(result);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return res.status(500).json({ error: msg });
  }
});

// ── Manager CRUD, Standby & Swap Routes (extracted to sanctumManagers.ts) ─────
router.use(sanctumManagersRouter);

export default router;
