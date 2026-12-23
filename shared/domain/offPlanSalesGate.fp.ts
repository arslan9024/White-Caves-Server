import type { OffPlanSaleDealDto, OffPlanSaleStage } from '../contracts/offPlanSales.types';

const STAGE_ORDER: readonly OffPlanSaleStage[] = [
  'LEAD_QUALIFIED',
  'EOI_BOOKING_PAID',
  'DEVELOPER_SPA_SIGNED',
  'OQOOD_4PCT_DLD_REGISTERED',
  'ESCROW_MILESTONES_ACTIVE',
  'HANDOVER_TITLE_DEED_ISSUED',
];

export interface OffPlanTransitionResult {
  readonly ok: boolean;
  readonly status: 'ALLOWED' | 'BLOCKED';
  readonly nextStage?: OffPlanSaleStage;
  readonly error?: string;
}

export function evaluateOffPlanTransition(
  deal: OffPlanSaleDealDto,
  targetStage: OffPlanSaleStage,
): OffPlanTransitionResult {
  const currentIdx = STAGE_ORDER.indexOf(deal.stage);
  const targetIdx = STAGE_ORDER.indexOf(targetStage);
  if (targetIdx < 0 || targetIdx !== currentIdx + 1) {
    return { ok: false, status: 'BLOCKED', error: `Invalid stage jump from ${deal.stage} to ${targetStage}` };
  }
  if (targetStage === 'OQOOD_4PCT_DLD_REGISTERED' && !deal.spaSigned) {
    return { ok: false, status: 'BLOCKED', error: 'Developer SPA must be signed before Oqood registration' };
  }
  if (targetStage === 'ESCROW_MILESTONES_ACTIVE' && !deal.oqood4PctPaid) {
    return { ok: false, status: 'BLOCKED', error: '4% DLD Oqood fee must be paid before escrow milestones' };
  }
  if (
    targetStage === 'HANDOVER_TITLE_DEED_ISSUED' &&
    deal.escrowMilestonesCompleted < deal.escrowMilestonesTotal
  ) {
    return { ok: false, status: 'BLOCKED', error: 'All escrow milestones must be completed before handover' };
  }
  return { ok: true, status: 'ALLOWED', nextStage: targetStage };
}
