// shared/contracts/leadLifecycle.fp.ts (Pure FP - AEG-046)

export type LeadStage =
  | 'ICE_COLD'
  | 'COLD'
  | 'BLUE_TICK_PENDING_INTENT'
  | 'WARM_QUALIFIED_ROLE'
  | 'DETAILS_VERIFIED'
  | 'HOT_FORM_A_SIGNED'
  | 'CLOSING_CONTRACT_SIGNED'
  | 'DEAL_COMPLETED';

export type LeadRole = 'UNKNOWN' | 'LANDLORD' | 'SELLER' | 'TENANT' | 'BUYER';

export type LifecycleEvent =
  | { type: 'LEAD_SAVED' }
  | { type: 'GREETING_SENT' }
  | { type: 'WHATSAPP_READ_RECEIPT' }
  | { type: 'DELIVERED_24H_FALLBACK' }
  | { type: 'INTENT_REPLIED'; intent: 'RENT' | 'SALE' }
  | { type: 'PROPERTY_DETAILS_SUBMITTED'; hasTitleDeed: boolean; askingPrice: number }
  | { type: 'FORM_A_EXECUTED'; otpVerified: boolean }
  | { type: 'DEAL_CONTRACT_EXECUTED'; contractType: 'MOU_FORM_F' | 'EJARI_TENANCY' }
  | { type: 'COMMISSION_SETTLED'; invoiceId: string };

export interface LeadLifecycleState {
  stage: LeadStage;
  role: LeadRole;
  completedSteps: LeadStage[];
  nextAction: string | null;
  isDealClosed: boolean;
}

export interface StageChecklistItem {
  stage: LeadStage;
  label: string;
  completed: boolean;
  isCurrent: boolean;
}

export const LEAD_STAGE_ORDER: readonly LeadStage[] = [
  'ICE_COLD',
  'COLD',
  'BLUE_TICK_PENDING_INTENT',
  'WARM_QUALIFIED_ROLE',
  'DETAILS_VERIFIED',
  'HOT_FORM_A_SIGNED',
  'CLOSING_CONTRACT_SIGNED',
  'DEAL_COMPLETED',
] as const;

const STAGE_LABELS: Record<LeadStage, string> = {
  ICE_COLD: 'Lead Saved',
  COLD: 'Greeting Sent',
  BLUE_TICK_PENDING_INTENT: 'Read / 24h Fallback (Prompt Rent or Sale)',
  WARM_QUALIFIED_ROLE: 'Role Qualified (Landlord / Seller)',
  DETAILS_VERIFIED: 'Details & Title Deed Verified',
  HOT_FORM_A_SIGNED: 'DLD Form A Signed',
  CLOSING_CONTRACT_SIGNED: 'Closing Contract Signed',
  DEAL_COMPLETED: 'Deal Completed & VAT Settled',
};

export function createInitialLifecycleState(): LeadLifecycleState {
  return {
    stage: 'ICE_COLD',
    role: 'UNKNOWN',
    completedSteps: ['ICE_COLD'],
    nextAction: 'SEND_INITIAL_GREETING',
    isDealClosed: false,
  };
}

export function transitionLeadLifecycle(
  current: LeadLifecycleState,
  event: LifecycleEvent
): LeadLifecycleState {
  switch (event.type) {
    case 'LEAD_SAVED':
      return current;

    case 'GREETING_SENT':
      if (current.stage !== 'ICE_COLD') return current;
      return advance(current, 'COLD', 'WAIT_FOR_READ_RECEIPT');

    case 'WHATSAPP_READ_RECEIPT':
    case 'DELIVERED_24H_FALLBACK':
      if (current.stage !== 'COLD') return current;
      return advance(current, 'BLUE_TICK_PENDING_INTENT', 'SEND_RENT_OR_SALE_PROMPT');

    case 'INTENT_REPLIED':
      if (current.stage !== 'BLUE_TICK_PENDING_INTENT') return current;
      return {
        ...advance(current, 'WARM_QUALIFIED_ROLE', 'REQUEST_PRICE_AND_TITLE_DEED'),
        role: event.intent === 'RENT' ? 'LANDLORD' : 'SELLER',
      };

    case 'PROPERTY_DETAILS_SUBMITTED':
      if (current.stage !== 'WARM_QUALIFIED_ROLE') return current;
      if (!event.hasTitleDeed || event.askingPrice <= 0) return current;
      return advance(current, 'DETAILS_VERIFIED', 'GENERATE_DLD_FORM_A');

    case 'FORM_A_EXECUTED':
      if (current.stage !== 'DETAILS_VERIFIED') return current;
      if (!event.otpVerified) return current;
      return advance(current, 'HOT_FORM_A_SIGNED', 'AWAIT_OFFER_AND_CONTRACT');

    case 'DEAL_CONTRACT_EXECUTED': {
      if (current.stage !== 'HOT_FORM_A_SIGNED') return current;
      const expected =
        current.role === 'LANDLORD' || current.role === 'TENANT' ? 'EJARI_TENANCY' : 'MOU_FORM_F';
      if (event.contractType !== expected) return current;
      return advance(current, 'CLOSING_CONTRACT_SIGNED', 'SETTLE_TRANSFER_AND_VAT_INVOICE');
    }

    case 'COMMISSION_SETTLED':
      if (current.stage !== 'CLOSING_CONTRACT_SIGNED') return current;
      if (!event.invoiceId.trim()) return current;
      return {
        ...advance(current, 'DEAL_COMPLETED', null),
        isDealClosed: true,
      };

    default:
      return current;
  }
}

export function getLifecycleChecklist(state: LeadLifecycleState): StageChecklistItem[] {
  const completedSet = new Set(state.completedSteps);
  return LEAD_STAGE_ORDER.map(stage => ({
    stage,
    label: STAGE_LABELS[stage],
    completed: completedSet.has(stage),
    isCurrent: state.stage === stage,
  }));
}

export function calculateLifecycleProgressPercent(state: LeadLifecycleState): number {
  const completedCount = new Set(state.completedSteps).size;
  return Math.round((completedCount / LEAD_STAGE_ORDER.length) * 100);
}

function advance(
  state: LeadLifecycleState,
  nextStage: LeadStage,
  nextAction: string | null
): LeadLifecycleState {
  return {
    ...state,
    stage: nextStage,
    completedSteps: Array.from(new Set([...state.completedSteps, nextStage])),
    nextAction,
  };
}
