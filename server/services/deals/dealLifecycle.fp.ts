// server/services/deals/dealLifecycle.fp.ts (Pure FP Facade - AEG-046, <350 lines)
import type {
  Deal,
  DealEvent,
  DealStage,
  DealTransitionResult,
} from '../../../shared/contracts/dealTypes.js';
import { SHARED_STAGES, transitionSharedDeal } from './dealShared.fp.js';
import { LEASING_CLOSING_STAGES, transitionLeasingClosing } from './leasingLifecycle.fp.js';
import { SALE_CLOSING_STAGES, transitionSaleClosing } from './saleLifecycle.fp.js';

export const DEAL_PIPELINES: Record<Deal['kind'], readonly DealStage[]> = {
  LEASING: [...SHARED_STAGES, ...LEASING_CLOSING_STAGES],
  SALE: [...SHARED_STAGES, ...SALE_CLOSING_STAGES],
};

export function transitionDeal(
  deal: Deal,
  event: DealEvent,
  now = new Date(Date.now()).toISOString()
): DealTransitionResult {
  const sharedResult = transitionSharedDeal(deal, event, now);
  if (sharedResult !== null) {
    return sharedResult;
  }

  if (deal.kind === 'LEASING') {
    return transitionLeasingClosing(deal, event, now);
  }
  return transitionSaleClosing(deal, event, now);
}
