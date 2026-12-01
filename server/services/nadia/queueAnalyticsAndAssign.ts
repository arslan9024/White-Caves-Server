import { prisma } from '../../database.js';

/**
 * Assign a queued conversation to an agent
 * Moves from queue to assigned state
 */
export async function assignFromQueue(queueId: string, agentPhone: string): Promise<any> {
  const queueEntry = await prisma.nadiaConversationQueue.findUnique({
    where: { id: queueId },
    include: {
      conversation: true,
    },
  });

  if (!queueEntry) {
    return null;
  }

  // Update queue status
  const updated = await prisma.nadiaConversationQueue.update({
    where: { id: queueId },
    data: {
      status: 'assigned',
      assignedAt: new Date(),
    },
    include: {
      conversation: true,
    },
  });

  // Update conversation status
  await prisma.nadiaConversation.update({
    where: { id: queueEntry.conversationId },
    data: {
      status: 'assigned_to_agent',
      agentPhone,
      routedAt: new Date(),
    },
  });

  return updated;
}

/**
 * Reassign a queued conversation (change priority or re-queue)
 */
export async function reassignQueuedConversation(
  queueId: string,
  newPriority?: number,
  reason?: string
) {
  const updateData: Record<string, unknown> = {};

  if (newPriority !== undefined) {
    updateData.priority = Math.max(1, Math.min(10, newPriority));
  }

  if (reason) {
    updateData.routingReason = reason;
  }

  return await prisma.nadiaConversationQueue.update({
    where: { id: queueId },
    data: updateData,
    include: {
      conversation: true,
    },
  });
}

/**
 * Remove a conversation from queue
 * Called when conversation is closed or assigned elsewhere
 */
export async function removeFromQueue(conversationId: string) {
  return await prisma.nadiaConversationQueue.deleteMany({
    where: { conversationId },
  });
}

// ============================================================================
// QUEUE ANALYTICS
// ============================================================================

/**
 * Get queue statistics for dashboard
 */
export async function getQueueStats() {
  const [totalQueued, hotCount, warmCount, coldCount, averageWaitTime, oldestQueuedEntry] =
    await Promise.all([
      prisma.nadiaConversationQueue.count({
        where: {
          status: {
            in: ['waiting', 'queued'],
          },
        },
      }),
      prisma.nadiaConversationQueue.count({
        where: {
          status: {
            in: ['waiting', 'queued'],
          },
          priority: { lte: 3 },
        },
      }),
      prisma.nadiaConversationQueue.count({
        where: {
          status: {
            in: ['waiting', 'queued'],
          },
          priority: { gt: 3, lte: 6 },
        },
      }),
      prisma.nadiaConversationQueue.count({
        where: {
          status: {
            in: ['waiting', 'queued'],
          },
          priority: { gt: 6 },
        },
      }),
      prisma.nadiaConversationQueue.aggregate({
        where: {
          status: {
            in: ['waiting', 'queued'],
          },
        },
        _avg: {
          priority: true,
        },
      }),
      prisma.nadiaConversationQueue.findFirst({
        where: {
          status: {
            in: ['waiting', 'queued'],
          },
        },
        orderBy: { queuedAt: 'asc' },
      }),
    ]);

  const oldestWaitMinutes = oldestQueuedEntry
    ? Math.round((Date.now() - oldestQueuedEntry.queuedAt.getTime()) / 60000)
    : 0;

  return {
    totalQueued,
    hotCount,
    warmCount,
    coldCount,
    averagePriority: Math.round((averageWaitTime._avg.priority || 5) * 10) / 10,
    oldestWaitMinutes,
    queueHealth:
      totalQueued === 0
        ? 'Empty'
        : totalQueued < 5
          ? 'Good'
          : totalQueued < 15
            ? 'Busy'
            : 'Overwhelmed',
  };
}
