// server/services/deals/leasingLifecycle.fp.ts (Pure FP - AEG-046, <350 lines)
import type {
  DealEvent,
  DealTransitionResult,
  LeasingClosingStage,
  LeasingDeal,
} from '../../../shared/contracts/dealTypes.js';

export const LEASING_CLOSING_STAGES: readonly LeasingClosingStage[] = [
  'OWNER_LISTING_AUTH',
  'TENANT_KYC_RESERVATION',
  'TENANCY_CONTRACT_DRAFTED',
  'TENANCY_CONTRACT_SIGNED',
  'CHEQUES_AND_DEPOSIT_COLLECTED',
  'EJARI_REGISTERED',
  'DEWA_AND_HANDOVER_COMPLETED',
  'COMPLETED',
];

export function transitionLeasingClosing(
  deal: LeasingDeal,
  event: DealEvent,
  now = new Date(Date.now()).toISOString()
): DealTransitionResult<LeasingDeal> {
  const fail = (error: string): DealTransitionResult<LeasingDeal> => ({ ok: false, error, deal });
  const ok = (toStage: LeasingClosingStage): DealTransitionResult<LeasingDeal> => ({
    ok: true,
    fromStage: deal.stage,
    toStage,
    deal: { ...deal, stage: toStage, updatedAt: now },
  });

  switch (event.type) {
    case 'AUTHORIZE_OWNER_LISTING':
      return deal.stage === 'OFFER_ACCEPTED'
        ? ok('OWNER_LISTING_AUTH')
        : fail(`Invalid leasing transition: ${deal.stage} -> OWNER_LISTING_AUTH`);
    case 'VERIFY_TENANT_KYC':
      return deal.stage === 'OWNER_LISTING_AUTH'
        ? ok('TENANT_KYC_RESERVATION')
        : fail(`Invalid leasing transition: ${deal.stage} -> TENANT_KYC_RESERVATION`);
    case 'DRAFT_TENANCY_CONTRACT':
      return deal.stage === 'TENANT_KYC_RESERVATION'
        ? ok('TENANCY_CONTRACT_DRAFTED')
        : fail(`Invalid leasing transition: ${deal.stage} -> TENANCY_CONTRACT_DRAFTED`);
    case 'SIGN_TENANCY_CONTRACT':
      return deal.stage === 'TENANCY_CONTRACT_DRAFTED'
        ? ok('TENANCY_CONTRACT_SIGNED')
        : fail(`Invalid leasing transition: ${deal.stage} -> TENANCY_CONTRACT_SIGNED`);
    case 'COLLECT_CHEQUES_AND_DEPOSIT':
      return deal.stage === 'TENANCY_CONTRACT_SIGNED'
        ? ok('CHEQUES_AND_DEPOSIT_COLLECTED')
        : fail(`Invalid leasing transition: ${deal.stage} -> CHEQUES_AND_DEPOSIT_COLLECTED`);
    case 'REGISTER_EJARI':
      return deal.stage === 'CHEQUES_AND_DEPOSIT_COLLECTED'
        ? ok('EJARI_REGISTERED')
        : fail(`Invalid leasing transition: ${deal.stage} -> EJARI_REGISTERED`);
    case 'COMPLETE_DEWA_HANDOVER':
      return deal.stage === 'EJARI_REGISTERED'
        ? ok('DEWA_AND_HANDOVER_COMPLETED')
        : fail(`Invalid leasing transition: ${deal.stage} -> DEWA_AND_HANDOVER_COMPLETED`);
    default:
      return fail(`Unsupported leasing event: ${event.type}`);
  }
}
