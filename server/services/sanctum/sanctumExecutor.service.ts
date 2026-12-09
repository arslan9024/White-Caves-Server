import { PrismaClient, type Prisma } from '@prisma/client';
import { evaluateAiGuardrail, sanitizeSanctumPayload } from './aiGuardrail.fp.js';
import { resolveTargetRoute, validateDelegationStep } from './sanctumRouter.fp.js';
import { tokenGovernor } from './tokenGovernor.service.js';

export interface DispatchTaskInput {
  sourceChannel: string;
  intent: string;
  payload: Record<string, unknown>;
  emergencyOverride?: boolean;
}

export interface TraceHop {
  nodeCode: string;
  tier: string;
  status: string;
  timestamp: string;
  boundTool?: string | null;
}

export class SanctumExecutorService {
  private readonly prisma: PrismaClient;

  constructor(prismaClient?: PrismaClient) {
    this.prisma = prismaClient ?? new PrismaClient();
  }

  public async dispatchAndExecute(input: DispatchTaskInput) {
    const guardrail = evaluateAiGuardrail(
      `${input.intent} ${JSON.stringify(input.payload)}`,
    );
    const sanitizedPayload = sanitizeSanctumPayload(input.payload);
    const ticketCode = `TKT-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

    if (guardrail.status === 'BLOCKED') {
      return this.prisma.sanctumTaskTicket.create({
        data: {
          ticketCode,
          sourceChannel: input.sourceChannel,
          intent: input.intent,
          payload: sanitizedPayload as Prisma.InputJsonValue,
          status: 'BLOCKED',
          guardrailStatus: 'BLOCKED',
          error: guardrail.reason ?? 'Blocked by AI Guardrail',
          trace: [],
        },
      });
    }

    const budget = tokenGovernor.canSpend(256);
    if (!budget.allowed) {
      return this.prisma.sanctumTaskTicket.create({
        data: {
          ticketCode,
          sourceChannel: input.sourceChannel,
          intent: input.intent,
          payload: sanitizedPayload as Prisma.InputJsonValue,
          status: 'BLOCKED',
          guardrailStatus: 'BUDGET_EXCEEDED',
          error: budget.reason ?? 'Token budget exceeded',
          trace: [],
        },
      });
    }

    const route = resolveTargetRoute(input.intent, input.sourceChannel);
    const chainCodes = [
      { code: 'ZOE-001', tier: 'ZOE' as const },
      { code: route.directorCode, tier: 'DIRECTOR' as const },
      { code: route.managerCode, tier: 'MANAGER' as const },
      { code: route.amgrCode, tier: 'AMGR' as const },
      { code: route.supervisorCode, tier: 'SUPERVISOR' as const },
    ];

    const trace: TraceHop[] = [];
    for (let i = 0; i < chainCodes.length; i++) {
      const current = chainCodes[i];
      if (i > 0) {
        const prev = chainCodes[i - 1];
        const check = validateDelegationStep(prev.tier, current.tier, input.emergencyOverride);
        if (!check.allowed) {
          throw new Error(check.reason ?? 'Invalid delegation step');
        }
      }
      trace.push({
        nodeCode: current.code,
        tier: current.tier,
        status: 'DELEGATED',
        timestamp: new Date().toISOString(),
        boundTool: current.tier === 'SUPERVISOR' ? 'leadDeduplicator.fp.ts' : null,
      });
    }

    const supervisorNode = await this.prisma.sanctumAgentNode.findUnique({
      where: { nodeCode: route.supervisorCode },
      select: { id: true, boundTool: true },
    });

    tokenGovernor.recordSpend(180);

    return this.prisma.sanctumTaskTicket.create({
      data: {
        ticketCode,
        sourceChannel: input.sourceChannel,
        intent: input.intent,
        payload: sanitizedPayload as Prisma.InputJsonValue,
        status: 'COMPLETED',
        currentNodeId: supervisorNode?.id ?? null,
        trace: trace as unknown as Prisma.InputJsonValue,
        tokenSpend: 180,
        guardrailStatus: 'PASS',
        result: {
          dispatchedTo: route.supervisorCode,
          boundTool: supervisorNode?.boundTool ?? 'leadDeduplicator.fp.ts',
          department: route.department,
        } as Prisma.InputJsonValue,
      },
    });
  }
}

export const sanctumExecutor = new SanctumExecutorService();
