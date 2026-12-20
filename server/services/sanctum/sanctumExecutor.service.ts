import type { PrismaClient, Prisma } from '@prisma/client';
import { prisma as defaultPrisma } from '../../database.js';
import { evaluateAiGuardrail, sanitizeSanctumPayload } from './aiGuardrail.fp.js';
import { resolveTargetRoute, validateDelegationStep } from './sanctumRouter.fp.js';
import { tokenGovernor } from './tokenGovernor.service.js';
import { getSocketServer } from '../socketServer.js';
import { normalizeUaePhone } from '../ai/leadDeduplicator.fp.js';
import { calculateNoticeDeadline } from '../compliance/reraRenewalMath.fp.js';
import { calculateVat } from '../compliance/vatInvoice.fp.js';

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
    this.prisma = prismaClient ?? defaultPrisma;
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
      const hop: TraceHop = {
        nodeCode: current.code,
        tier: current.tier,
        status: 'DELEGATED',
        timestamp: new Date().toISOString(),
        boundTool: current.tier === 'SUPERVISOR' ? 'leadDeduplicator.fp.ts' : null,
      };
      trace.push(hop);
      (getSocketServer() as unknown as { io?: { emit: (ev: string, data: unknown) => void } })?.io?.emit(
        'sanctum:hop',
        { ticketCode, hop },
      );
    }

    const supervisorNode = await this.prisma.sanctumAgentNode.findUnique({
      where: { nodeCode: route.supervisorCode },
      select: { id: true, boundTool: true },
    });

    const boundTool = supervisorNode?.boundTool ?? 'leadDeduplicator.fp.ts';
    const toolOutput: Record<string, unknown> = {};
    const rawPhone = (sanitizedPayload.phone ?? sanitizedPayload.tenantPhone) as string | undefined;
    if (boundTool === 'leadDeduplicator.fp.ts' && rawPhone) {
      const normalizedPhone = normalizeUaePhone(rawPhone);
      toolOutput.normalizedPhone = normalizedPhone;
      const existingLead = await this.prisma.lead.findFirst({
        where: { phone: normalizedPhone },
        select: { id: true },
      });
      if (!existingLead) {
        const createdLead = await this.prisma.lead.create({
          data: {
            name: String(sanitizedPayload.tenantName ?? sanitizedPayload.name ?? 'Web Inquiry'),
            phone: normalizedPhone,
            email: sanitizedPayload.tenantEmail ? String(sanitizedPayload.tenantEmail) : null,
            source: input.sourceChannel,
            status: 'NEW',
          },
          select: { id: true },
        });
        toolOutput.leadId = createdLead.id;
        toolOutput.leadAction = 'CREATED';
      } else {
        toolOutput.leadId = existingLead.id;
        toolOutput.leadAction = 'DEDUPLICATED';
      }
    } else if (boundTool === 'reraRenewalMath.fp.ts' && sanitizedPayload.leaseEndDate) {
      toolOutput.reraNoticeDeadline = calculateNoticeDeadline(
        String(sanitizedPayload.leaseEndDate),
      );
    } else if (boundTool === 'vatInvoice.fp.ts' && sanitizedPayload.amountAed) {
      toolOutput.vatSummary = calculateVat([
        {
          description: input.intent,
          amountAed: Number(sanitizedPayload.amountAed),
          vatApplicable: true,
        },
      ]);
    }

    tokenGovernor.recordSpend(180);

    const ticket = await this.prisma.sanctumTaskTicket.create({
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
          boundTool,
          department: route.department,
          toolOutput,
        } as Prisma.InputJsonValue,
      },
    });

    (getSocketServer() as unknown as { io?: { emit: (ev: string, data: unknown) => void } })?.io?.emit(
      'sanctum:ticket:completed',
      { ticketCode, status: ticket.status, result: ticket.result },
    );

    return ticket;
  }
}

export const sanctumExecutor = new SanctumExecutorService();
