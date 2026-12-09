/**
 * leadToDealPipeline.ts
 * White Caves Real Estate LLC — Lead-to-Deal Lifecycle State Machine, FIFO Queue & Idempotency Guard
 *
 * Enforces:
 * - Deterministic 8-step progression from Discovery (Part 1) to Hot Lead -> Deal Start
 * - Strict idempotency ("never send a single message again" to the same phone + step/template)
 * - FIFO action queue for ordered lead processing
 *
 * Standard: AEGIS Single Purpose File Law (< 350 lines, AEG-042).
 */

export type LeadPipelineStep =
  | 'DISCOVERY'
  | 'CONVERSATION_PART_A_GREETING'
  | 'CONVERSATION_PART_B_ICE_BREAKER'
  | 'CONVERSATION_PART_C_RENT_OR_SALE_INQUIRY'
  | 'OPT_OUT_DNC'
  | 'AVAILABILITY_CHECK'
  | 'PRICING_VERIFICATION'
  | 'DOCS_MEDIA_INTAKE'
  | 'HOT_LEAD'
  | 'DEAL_START';

export type LeadPipelineEvent =
  | 'SYNCED_FROM_SHEET'
  | 'GREETING_DISPATCHED'
  | 'ICE_BREAKER_DISPATCHED'
  | 'RENT_OR_SALE_INQUIRY_DISPATCHED'
  | 'REPLIED_STOP'
  | 'REPLIED_AVAILABLE'
  | 'PRICE_CONFIRMED'
  | 'DOCS_RECEIVED'
  | 'QUALIFIED_HOT'
  | 'CONVERTED_TO_DEAL';

export interface LeadPipelineState {
  phoneDigits: string;
  ownerName: string;
  cluster: string;
  step: LeadPipelineStep;
  campaignFinished: boolean;
  leadLifecycleEnded: boolean;
  dealStarted: boolean;
  updatedAt: string;
}

export interface QueuedLeadAction {
  phoneDigits: string;
  event: LeadPipelineEvent;
  templateId?: string;
  enqueuedAt: string;
}

/**
 * Deterministic switch-based state machine from Discovery -> Hot Lead -> Deal Start.
 */
export function transitionLeadLifecycleStep(
  current: LeadPipelineStep,
  event: LeadPipelineEvent,
): LeadPipelineStep {
  if (current === 'OPT_OUT_DNC' || current === 'DEAL_START') {
    return current;
  }

  switch (event) {
    case 'SYNCED_FROM_SHEET':
      return 'DISCOVERY';
    case 'GREETING_DISPATCHED':
      return current === 'DISCOVERY' ? 'CONVERSATION_PART_A_GREETING' : current;
    case 'ICE_BREAKER_DISPATCHED':
      return current === 'CONVERSATION_PART_A_GREETING' ? 'CONVERSATION_PART_B_ICE_BREAKER' : current;
    case 'RENT_OR_SALE_INQUIRY_DISPATCHED':
      return current === 'CONVERSATION_PART_B_ICE_BREAKER'
        ? 'CONVERSATION_PART_C_RENT_OR_SALE_INQUIRY'
        : current;
    case 'REPLIED_STOP':
      return 'OPT_OUT_DNC';
    case 'REPLIED_AVAILABLE':
      return 'AVAILABILITY_CHECK';
    case 'PRICE_CONFIRMED':
      return 'PRICING_VERIFICATION';
    case 'DOCS_RECEIVED':
      return 'DOCS_MEDIA_INTAKE';
    case 'QUALIFIED_HOT':
      return 'HOT_LEAD';
    case 'CONVERTED_TO_DEAL':
      return current === 'HOT_LEAD' ? 'DEAL_START' : current;
    default:
      return current;
  }
}

export function applyLeadPipelineEvent(
  state: LeadPipelineState,
  event: LeadPipelineEvent,
  nowIso = new Date().toISOString(),
): LeadPipelineState {
  const nextStep = transitionLeadLifecycleStep(state.step, event);
  const isHotOrDeal = nextStep === 'HOT_LEAD' || nextStep === 'DEAL_START';

  return {
    ...state,
    step: nextStep,
    campaignFinished: isHotOrDeal || nextStep === 'OPT_OUT_DNC',
    leadLifecycleEnded: nextStep === 'DEAL_START' || nextStep === 'OPT_OUT_DNC',
    dealStarted: nextStep === 'DEAL_START',
    updatedAt: nowIso,
  };
}

/**
 * Strict idempotency guard: guarantees a message for (phoneDigits, messageKey)
 * is NEVER sent more than once.
 */
export class OutboundIdempotencyGuard {
  private readonly sentKeys = new Set<string>();

  private makeKey(phoneDigits: string, messageKey: string): string {
    const cleanPhone = phoneDigits.replace(/\D/g, '');
    return `${cleanPhone}::${messageKey.trim().toLowerCase()}`;
  }

  hasSent(phoneDigits: string, messageKey: string): boolean {
    return this.sentKeys.has(this.makeKey(phoneDigits, messageKey));
  }

  markSent(phoneDigits: string, messageKey: string): boolean {
    const key = this.makeKey(phoneDigits, messageKey);
    if (this.sentKeys.has(key)) {
      return false;
    }
    this.sentKeys.add(key);
    return true;
  }

  size(): number {
    return this.sentKeys.size;
  }
}

/**
 * FIFO Queue for ordered lead pipeline actions.
 */
export class LeadActionQueue {
  private readonly items: QueuedLeadAction[] = [];

  enqueue(action: Omit<QueuedLeadAction, 'enqueuedAt'>): void {
    this.items.push({
      ...action,
      enqueuedAt: new Date().toISOString(),
    });
  }

  dequeue(): QueuedLeadAction | undefined {
    return this.items.shift();
  }

  peek(): QueuedLeadAction | undefined {
    return this.items[0];
  }

  size(): number {
    return this.items.length;
  }
}
