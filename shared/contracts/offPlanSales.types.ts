export type OffPlanSaleStage =
  | 'LEAD_QUALIFIED'
  | 'EOI_BOOKING_PAID'
  | 'DEVELOPER_SPA_SIGNED'
  | 'OQOOD_4PCT_DLD_REGISTERED'
  | 'ESCROW_MILESTONES_ACTIVE'
  | 'HANDOVER_TITLE_DEED_ISSUED';

export interface OffPlanSaleDealDto {
  readonly id: string;
  readonly dealNumber: string;
  readonly businessActivity: 'OFF_PLAN_PRIMARY';
  readonly supervisorActorCode: 'SUP-OP-06';
  readonly stage: OffPlanSaleStage;
  readonly developerName: string;
  readonly projectName: string;
  readonly unitNumber: string;
  readonly agreedPriceAed: number;
  readonly oqood4PctPaid: boolean;
  readonly spaSigned: boolean;
  readonly escrowMilestonesCompleted: number;
  readonly escrowMilestonesTotal: number;
}
