import type { PrismaClient } from '@prisma/client';
import { prisma as defaultPrisma } from '../../database.js';
import { ninaCoBrokeClassifier } from './NinaCoBrokeIntentClassifier';
import {
  matchCoBrokeToInternalInventory,
  matchCoBrokeToInternalLeads,
  calculateCoBrokeSplit,
} from './coBrokeMatching.fp';
import type { ClassifiedCoBrokeIntent } from './coBrokeTypes';

export interface CoBrokeResponsePayload {
  threadId: string;
  intent: ClassifiedCoBrokeIntent;
  partnerAgentId: string;
  replyText: string;
  matchedCount: number;
  taskId?: string;
  formIStatus: string;
}

export class LindaCoBrokeResponder {
  private prisma: PrismaClient;

  constructor(prismaClient?: PrismaClient) {
    this.prisma = prismaClient ?? defaultPrisma;
  }

  /**
   * Generates a sanitized WhatsApp auto-reply draft without exposing unit or plot numbers.
   */
  public generateSanitizedReply(
    intent: ClassifiedCoBrokeIntent,
    agentName: string,
    matchedInventoryCount: number,
    matchedLeadsCount: number
  ): string {
    const greeting = `Hello ${agentName.split(' ')[0] || 'Partner'}, thank you for reaching out to White Caves.`;

    if (intent.direction === 'ASKING') {
      if (matchedInventoryCount > 0) {
        return (
          `${greeting} We have ${matchedInventoryCount} matching verified ${intent.dealType.toLowerCase()} ` +
          `options in ${intent.community} (${intent.bedrooms || '3-4'}BR). ` +
          `Under RERA guidelines, a standard Form I (Agent-to-Agent Cooperation) is required before sharing ` +
          `exact unit numbers and scheduling viewings. Our team has prepared the agreement.`
        );
      } else {
        return (
          `${greeting} We have noted your ${intent.dealType.toLowerCase()} client inquiry for ${intent.community}. ` +
          `Our acquisitions desk is checking off-market stock and will share matching options with Form I.`
        );
      }
    } else {
      // PROVIDING
      return (
        `${greeting} Thank you for sharing your direct ${intent.dealType.toLowerCase()} listing in ${intent.community}. ` +
        `We have ${matchedLeadsCount > 0 ? matchedLeadsCount : 'active'} registered pre-qualified clients. ` +
        `We are logging this under a standard 50/50 co-broke agreement. Please review the RERA Form I link to proceed.`
      );
    }
  }

  /**
   * Core orchestrator: Handles inbound message from an agent D2 partner
   */
  public async handleInboundMessage(
    partnerPhoneE164: string,
    rawMessage: string,
    io?: any
  ): Promise<CoBrokeResponsePayload | null> {
    const partner = await this.prisma.partnerAgent.findUnique({
      where: { phoneE164: partnerPhoneE164 },
    });

    if (!partner || !partner.active) {
      return null;
    }

    // 1. Classify with Nina into 1 of 8 cases
    const intent = ninaCoBrokeClassifier.classify(rawMessage);

    // 2. Fetch inventory or leads for matching
    let matchedPropertyIds: string[] = [];
    let matchedLeadIds: string[] = [];
    let sanitizedInventoryCount = 0;
    let sanitizedLeadsCount = 0;

    if (intent.direction === 'ASKING') {
      const internalProps = await this.prisma.property.findMany({
        take: 30,
        where: { status: 'AVAILABLE' },
      });
      const matches = matchCoBrokeToInternalInventory(intent, internalProps);
      matchedPropertyIds = matches.map((m: any) => m.id);
      sanitizedInventoryCount = matches.length;
    } else {
      const internalLeads = await this.prisma.lead.findMany({
        take: 30,
        where: { status: { in: ['NEW', 'ACTIVE', 'QUALIFIED', 'ACTIVE_QUALIFIED'] } },
      });
      const matches = matchCoBrokeToInternalLeads(intent, internalLeads);
      matchedLeadIds = matches.map((m: any) => m.id);
      sanitizedLeadsCount = matches.length;
    }

    // 3. Create or Update CoBrokeThread & CoBrokeIntentLog
    const thread = await this.prisma.coBrokeThread.create({
      data: {
        partnerAgentId: partner.id,
        dealType: intent.dealType,
        direction: intent.direction,
        counterpartyRole: intent.counterpartyRole,
        caseCode: intent.caseCode,
        community: intent.community,
        layoutCode: intent.layoutCode,
        bedrooms: intent.bedrooms,
        budgetOrPriceAed: intent.budgetOrPriceAed,
        chequesCount: intent.chequesCount,
        matchedPropertyIds,
        matchedLeadIds,
        reraFormIStatus: 'PENDING',
        status: matchedPropertyIds.length > 0 || matchedLeadIds.length > 0 ? 'MATCHED' : 'OPEN',
        rawMessage,
      },
    });

    await this.prisma.coBrokeIntentLog.create({
      data: {
        partnerAgentId: partner.id,
        threadId: thread.id,
        dealType: intent.dealType,
        direction: intent.direction,
        counterpartyRole: intent.counterpartyRole,
        caseCode: intent.caseCode,
        community: intent.community,
        layoutCode: intent.layoutCode,
        bedrooms: intent.bedrooms,
        budgetOrPriceAed: intent.budgetOrPriceAed,
        chequesCount: intent.chequesCount,
        matchedPropertyIds,
        matchedLeadIds,
        reraFormIStatus: 'PENDING',
        status: thread.status,
        rawMessage,
      },
    });

    // 4. Auto-create RERA Form I Task in TMS (TaskNodeRecord)
    const taskCode = `TMS-FORMI-${Date.now().toString().slice(-6)}`;
    let tmsTaskId: string | undefined;
    try {
      const task = await this.prisma.taskNodeRecord.create({
        data: {
          taskCode,
          title: `RERA Form I: A2A Co-Broke with ${partner.fullName} (${intent.caseCode})`,
          category: 'COMPLIANCE',
          priority: 'HIGH',
          status: 'PENDING',
          action: 'GENERATE_AND_DISPATCH_FORM_I',
          results: `A2A Co-Broking request detected. Broker: ${partner.fullName} (${partner.brokerageName || 'Agency'}). 50/50 split.`,
          meritXP: 45,
          statutoryAuthority: 'RERA_DUBAI_FORM_I',
          actorType: 'AI_EMPLOYEE',
          actorCode: 'SUP-05-2-01-1',
          actorName: 'AI Supervisor Nina & Linda',
          departmentCode: 'DEPT-05',
          divisionCode: 'DIV-05-2',
          supervisorCode: 'SUP-05-2-01-1',
          supervisorChain: 'MD-01 -> WC-COO-01 -> DIR-05 -> MGR-05-2 -> AMGR-05-2-01 -> SUP-05-2-01-1',
        },
      });
      tmsTaskId = task.id;
    } catch {
      // Continue gracefully if task creation meets any constraint
    }

    // 5. Build sanitized reply
    const replyText = this.generateSanitizedReply(
      intent,
      partner.fullName,
      sanitizedInventoryCount,
      sanitizedLeadsCount
    );

    // 6. Emit Socket.IO Event if provided
    if (io && typeof io.emit === 'function') {
      io.emit('cobroke:intent_detected', {
        threadId: thread.id,
        partnerAgent: {
          id: partner.id,
          fullName: partner.fullName,
          phoneE164: partner.phoneE164,
          brokerageName: partner.brokerageName,
        },
        intent,
        matchedPropertyIds,
        matchedLeadIds,
        replyText,
        taskId: tmsTaskId,
      });
    }

    return {
      threadId: thread.id,
      intent,
      partnerAgentId: partner.id,
      replyText,
      matchedCount: matchedPropertyIds.length + matchedLeadIds.length,
      taskId: tmsTaskId,
      formIStatus: 'PENDING',
    };
  }
}

export const lindaCoBrokeResponder = new LindaCoBrokeResponder();
