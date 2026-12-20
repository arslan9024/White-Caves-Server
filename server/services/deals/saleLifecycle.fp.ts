// server/services/deals/saleLifecycle.fp.ts (Pure FP - AEG-046, <350 lines)
import type {
  DealEvent,
  DealTransitionResult,
  SaleClosingStage,
  SaleDeal,
} from '../../../shared/contracts/dealTypes.js';

export const SALE_CLOSING_STAGES: readonly SaleClosingStage[] = [
  'RERA_FORMS_A_AND_B_SIGNED',
  'FORM_F_MOU_SIGNED',
  'AML_KYC_AND_SECURITY_DEPOSIT',
  'DEVELOPER_NOC_AND_CLEARANCES',
  'DLD_TRUSTEE_TRANSFER',
  'COMPLETED',
];

export function transitionSaleClosing(
  deal: SaleDeal,
  event: DealEvent,
  now = new Date(Date.now()).toISOString()
): DealTransitionResult<SaleDeal> {
  const fail = (error: string): DealTransitionResult<SaleDeal> => ({ ok: false, error, deal });
  const ok = (toStage: SaleClosingStage): DealTransitionResult<SaleDeal> => ({
    ok: true,
    fromStage: deal.stage,
    toStage,
    deal: { ...deal, stage: toStage, updatedAt: now },
  });

  switch (event.type) {
    case 'SIGN_RERA_FORMS_A_AND_B':
      return deal.stage === 'OFFER_ACCEPTED'
        ? ok('RERA_FORMS_A_AND_B_SIGNED')
        : fail(`Invalid sale transition: ${deal.stage} -> RERA_FORMS_A_AND_B_SIGNED`);
    case 'SIGN_FORM_F_MOU':
      return deal.stage === 'RERA_FORMS_A_AND_B_SIGNED'
        ? ok('FORM_F_MOU_SIGNED')
        : fail(`Invalid sale transition: ${deal.stage} -> FORM_F_MOU_SIGNED`);
    case 'COMPLETE_AML_AND_DEPOSIT':
      return deal.stage === 'FORM_F_MOU_SIGNED'
        ? ok('AML_KYC_AND_SECURITY_DEPOSIT')
        : fail(`Invalid sale transition: ${deal.stage} -> AML_KYC_AND_SECURITY_DEPOSIT`);
    case 'OBTAIN_DEVELOPER_NOC':
      return deal.stage === 'AML_KYC_AND_SECURITY_DEPOSIT'
        ? ok('DEVELOPER_NOC_AND_CLEARANCES')
        : fail(`Invalid sale transition: ${deal.stage} -> DEVELOPER_NOC_AND_CLEARANCES`);
    case 'COMPLETE_DLD_TRANSFER':
      return deal.stage === 'DEVELOPER_NOC_AND_CLEARANCES'
        ? ok('DLD_TRUSTEE_TRANSFER')
        : fail(`Invalid sale transition: ${deal.stage} -> DLD_TRUSTEE_TRANSFER`);
    default:
      return fail(`Unsupported sale event: ${event.type}`);
  }
}
