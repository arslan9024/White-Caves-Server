/**
 * @file shared/domain/whiteCavesActionQueues.fp.ts
 * @description Immutable FIFO Action Queues for White Caves Real Estate LLC.
 *              Zoe (AICCSanctum) executes automated steps; Managing Director approves final gates.
 * @compliance AEG-042 (< 350 lines), AEG-043-P (Privacy Masking), AEG-046 (Pure FP)
 */

export type QueueName =
  'LEAD_INTAKE_QUEUE' | 'PROPERTY_VERIFICATION_QUEUE' | 'DEAL_CLOSING_QUEUE' | 'PDC_CHEQUE_QUEUE';

export type ExecutionAuthority = 'ZOE_AICC_SANCTUM' | 'HUMAN_THE_HUB' | 'MD_FLOOR_13_APPROVAL';

export interface QueuedAction<TPayload = Record<string, unknown>> {
  readonly actionId: string;
  readonly queue: QueueName;
  readonly sequenceStep: number;
  readonly actionName: string;
  readonly targetTreeNodeId: string;
  readonly authority: ExecutionAuthority;
  readonly requiresMdSignOff: boolean;
  readonly enqueuedAt: string;
  readonly payload: TPayload;
}

export interface FIFOQueueState<TPayload = Record<string, unknown>> {
  readonly queueName: QueueName;
  readonly items: readonly QueuedAction<TPayload>[];
  readonly completedCount: number;
}

export function createQueue<TPayload = Record<string, unknown>>(
  queueName: QueueName
): FIFOQueueState<TPayload> {
  return { queueName, items: [], completedCount: 0 };
}

/** Pure FIFO Enqueue: appends new action to the tail without mutating state */
export function enqueueAction<TPayload>(
  state: FIFOQueueState<TPayload>,
  action: Omit<QueuedAction<TPayload>, 'sequenceStep' | 'queue'>
): FIFOQueueState<TPayload> {
  const nextStep = state.completedCount + state.items.length + 1;
  const entry: QueuedAction<TPayload> = {
    ...action,
    queue: state.queueName,
    sequenceStep: nextStep,
  };
  return {
    ...state,
    items: [...state.items, entry],
  };
}

/** Pure FIFO Dequeue: pops the oldest head action for sequential execution */
export function dequeueNextAction<TPayload>(state: FIFOQueueState<TPayload>): {
  nextAction: QueuedAction<TPayload> | null;
  remainingQueue: FIFOQueueState<TPayload>;
} {
  if (state.items.length === 0) {
    return { nextAction: null, remainingQueue: state };
  }
  const [head, ...tail] = state.items;
  return {
    nextAction: head,
    remainingQueue: {
      ...state,
      items: tail,
      completedCount: state.completedCount + 1,
    },
  };
}

/** Filter all pending actions across queues that require Managing Director sign-off */
export function getMdEscalationItems<TPayload>(
  queues: readonly FIFOQueueState<TPayload>[]
): QueuedAction<TPayload>[] {
  return queues
    .flatMap(q => q.items)
    .filter(item => item.requiresMdSignOff || item.authority === 'MD_FLOOR_13_APPROVAL');
}

/** Seed standard operational action sequences linking Zoe (AICCSanctum) -> MD (Floor 13) */
export function seedStandardWorkflowQueues(nowIso = new Date().toISOString()) {
  let leadQ = createQueue('LEAD_INTAKE_QUEUE');
  leadQ = enqueueAction(leadQ, {
    actionId: 'ACT-LEAD-01',
    actionName: 'deduplicateAndClassifyLead()',
    targetTreeNodeId: 'LEAF_OPERATIONAL_OBJECTS',
    authority: 'ZOE_AICC_SANCTUM',
    requiresMdSignOff: false,
    enqueuedAt: nowIso,
    payload: { handler: 'Linda (AI)', slaMinutes: 5 },
  });
  leadQ = enqueueAction(leadQ, {
    actionId: 'ACT-LEAD-02',
    actionName: 'enforce120MinClawbackCheck()',
    targetTreeNodeId: 'LEAF_OPERATIONAL_OBJECTS',
    authority: 'ZOE_AICC_SANCTUM',
    requiresMdSignOff: false,
    enqueuedAt: nowIso,
    payload: { handler: 'Zoe Governance', clawbackMinutes: 120 },
  });

  let verifyQ = createQueue('PROPERTY_VERIFICATION_QUEUE');
  verifyQ = enqueueAction(verifyQ, {
    actionId: 'ACT-PROP-01',
    actionName: 'validateDewaAndClusterProof()',
    targetTreeNodeId: 'DEPT_07',
    authority: 'ZOE_AICC_SANCTUM',
    requiresMdSignOff: false,
    enqueuedAt: nowIso,
    payload: { maskRule: 'AEG-043-P' },
  });
  verifyQ = enqueueAction(verifyQ, {
    actionId: 'ACT-PROP-02',
    actionName: 'approveOwnerContactUnlockAndXP()',
    targetTreeNodeId: 'FLOOR_13_MD_OFFICE',
    authority: 'MD_FLOOR_13_APPROVAL',
    requiresMdSignOff: true,
    enqueuedAt: nowIso,
    payload: { approver: 'Arslan Malik (MD)' },
  });

  let dealQ = createQueue('DEAL_CLOSING_QUEUE');
  dealQ = enqueueAction(dealQ, {
    actionId: 'ACT-DEAL-01',
    actionName: 'verifyKycAndDraftDldContract()',
    targetTreeNodeId: 'DEPT_11',
    authority: 'HUMAN_THE_HUB',
    requiresMdSignOff: false,
    enqueuedAt: nowIso,
    payload: { forms: ['Form A', 'Form B', 'Form F', 'Tenancy'] },
  });
  dealQ = enqueueAction(dealQ, {
    actionId: 'ACT-DEAL-02',
    actionName: 'signOffDealAndReleaseCommissionPayout()',
    targetTreeNodeId: 'WHITE_CAVES',
    authority: 'MD_FLOOR_13_APPROVAL',
    requiresMdSignOff: true,
    enqueuedAt: nowIso,
    payload: { approver: 'Arslan Malik (MD)', vatRate: 0.05 },
  });

  return { leadQ, verifyQ, dealQ };
}
