// server/services/deals/dealShared.fp.ts (Pure FP - AEG-046, <350 lines)
import type {
  Deal,
  DealEvent,
  DealTransitionResult,
  SharedDealStage,
} from '../../../shared/contracts/dealTypes.js';

export const SHARED_STAGES: readonly SharedDealStage[] = [
  'LEAD_QUALIFIED',
  'VIEWING_SCHEDULED',
  'VIEWING_COMPLETED',
  'OFFER_SUBMITTED',
  'OFFER_NEGOTIATION',
  'OFFER_ACCEPTED',
  'OFFER_REJECTED',
];

export function transitionSharedDeal<T extends Deal>(
  deal: T,
  event: DealEvent,
  now = new Date(Date.now()).toISOString()
): DealTransitionResult<T> | null {
  const fail = (error: string): DealTransitionResult<T> => ({ ok: false, error, deal });
  const ok = (toStage: SharedDealStage, patch: Partial<T> = {}): DealTransitionResult<T> => ({
    ok: true,
    fromStage: deal.stage,
    toStage,
    deal: { ...deal, ...patch, stage: toStage, updatedAt: now },
  });

  switch (event.type) {
    case 'SCHEDULE_VIEWING':
      return deal.stage === 'LEAD_QUALIFIED'
        ? ok('VIEWING_SCHEDULED')
        : fail(`Invalid transition: ${deal.stage} -> VIEWING_SCHEDULED`);
    case 'COMPLETE_VIEWING':
      return deal.stage === 'VIEWING_SCHEDULED'
        ? ok('VIEWING_COMPLETED')
        : fail(`Invalid transition: ${deal.stage} -> VIEWING_COMPLETED`);
    case 'SUBMIT_OFFER':
      return deal.stage === 'VIEWING_COMPLETED'
        ? ok('OFFER_SUBMITTED', { offerAmountAed: event.amountAed } as Partial<T>)
        : fail(`Invalid transition: ${deal.stage} -> OFFER_SUBMITTED`);
    case 'ENTER_NEGOTIATION':
      return deal.stage === 'OFFER_SUBMITTED'
        ? ok('OFFER_NEGOTIATION', {
            offerAmountAed: event.amountAed ?? deal.offerAmountAed,
          } as Partial<T>)
        : fail(`Invalid transition: ${deal.stage} -> OFFER_NEGOTIATION`);
    case 'ACCEPT_OFFER':
      return deal.stage === 'OFFER_SUBMITTED' || deal.stage === 'OFFER_NEGOTIATION'
        ? ok('OFFER_ACCEPTED')
        : fail(`Invalid transition: ${deal.stage} -> OFFER_ACCEPTED`);
    case 'REJECT_OFFER':
      return deal.stage === 'OFFER_SUBMITTED' || deal.stage === 'OFFER_NEGOTIATION'
        ? ok('OFFER_REJECTED')
        : fail(`Invalid transition: ${deal.stage} -> OFFER_REJECTED`);
    default:
      return null;
  }
}
