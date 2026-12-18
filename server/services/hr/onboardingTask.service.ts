/**
 * onboardingTask.service.ts — OOP TMS Task Creator for Accepted Job Offers (AEG-046)
 */

import type { PrismaClient } from '@prisma/client';
import logger from '../../utils/logger.js';
import type { JobOfferPayload } from './jobOffer.types.js';
import { buildAcceptedOfferTaskPlan } from './onboardingTaskPlan.fp.js';

export class OnboardingTaskService {
  private readonly prisma: PrismaClient;

  constructor(prismaClient: PrismaClient) {
    this.prisma = prismaClient;
  }

  public async createTasksForAcceptedOffer(
    offerCode: string,
    offer: JobOfferPayload
  ): Promise<string[]> {
    const plan = buildAcceptedOfferTaskPlan(offer);
    const createdCodes: string[] = [];

    for (const spec of plan) {
      const taskCode = `OFFER-${offerCode}-${spec.taskCodeSuffix}`;
      try {
        const existing = await this.prisma.taskNodeRecord.findUnique({
          where: { taskCode },
          select: { taskCode: true },
        });
        if (existing) {
          createdCodes.push(taskCode);
          continue;
        }

        await this.prisma.taskNodeRecord.create({
          data: {
            taskCode,
            title: spec.title,
            category: spec.category,
            priority: spec.priority,
            status: 'PENDING',
            action: spec.action,
            results: `Due: ${spec.dueDateIso.slice(0, 10)} | Offer: ${offerCode}`,
            statutoryAuthority: spec.statutoryAuthority,
            actorType: 'AI_EMPLOYEE',
            actorCode: spec.supervisorCode,
            actorName: spec.supervisorCode,
            departmentCode: spec.departmentCode,
            divisionCode: spec.divisionCode,
            supervisorCode: spec.supervisorCode,
            supervisorChain: spec.supervisorChain,
          },
        });
        createdCodes.push(taskCode);
      } catch (err) {
        logger.warn('[OnboardingTaskService] Failed to create TMS task', {
          taskCode,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    return createdCodes;
  }
}
