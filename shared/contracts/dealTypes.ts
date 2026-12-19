// shared/contracts/dealTypes.ts (AEG-042 <350 lines, AEG-046 Pure Types)

import type { SalesBusinessActivity } from './salesActivity.types';

export type { BusinessActivity, SalesBusinessActivity } from './salesActivity.types';

export type DealPartyRole = 'LANDLORD' | 'TENANT' | 'SELLER' | 'BUYER';

export type SharedDealStage =
  | 'LEAD_QUALIFIED'
  | 'VIEWING_SCHEDULED'
  | 'VIEWING_COMPLETED'
  | 'OFFER_SUBMITTED'
  | 'OFFER_NEGOTIATION'
  | 'OFFER_ACCEPTED'
  | 'OFFER_REJECTED';

export type LeasingClosingStage =
  | 'OWNER_LISTING_AUTH'
  | 'TENANT_KYC_RESERVATION'
  | 'TENANCY_CONTRACT_DRAFTED'
  | 'TENANCY_CONTRACT_SIGNED'
  | 'CHEQUES_AND_DEPOSIT_COLLECTED'
  | 'EJARI_REGISTERED'
  | 'DEWA_AND_HANDOVER_COMPLETED'
  | 'COMPLETED';

export type SaleClosingStage =
  | 'RERA_FORMS_A_AND_B_SIGNED'
  | 'FORM_F_MOU_SIGNED'
  | 'AML_KYC_AND_SECURITY_DEPOSIT'
  | 'DEVELOPER_NOC_AND_CLEARANCES'
  | 'DLD_TRUSTEE_TRANSFER'
  | 'COMPLETED';

export type DealStage = SharedDealStage | LeasingClosingStage | SaleClosingStage;

export interface DealPartyRef {
  id: string;
  role: DealPartyRole;
}

export interface BaseDeal {
  id: string;
  propertyId: string;
  area: string;
  stage: DealStage;
  offerAmountAed?: number;
  updatedAt: string;
}

export interface LeasingDeal extends BaseDeal {
  kind: 'LEASING';
  landlord: DealPartyRef & { role: 'LANDLORD' };
  tenant: DealPartyRef & { role: 'TENANT' };
}

export interface SaleDeal extends BaseDeal {
  kind: 'SALE';
  businessActivity?: SalesBusinessActivity;
  seller: DealPartyRef & { role: 'SELLER' };
  buyer: DealPartyRef & { role: 'BUYER' };
}

export type Deal = LeasingDeal | SaleDeal;

export type DealEvent =
  | { type: 'SCHEDULE_VIEWING' }
  | { type: 'COMPLETE_VIEWING' }
  | { type: 'SUBMIT_OFFER'; amountAed: number }
  | { type: 'ENTER_NEGOTIATION'; amountAed?: number }
  | { type: 'ACCEPT_OFFER' }
  | { type: 'REJECT_OFFER' }
  | { type: 'AUTHORIZE_OWNER_LISTING' }
  | { type: 'VERIFY_TENANT_KYC' }
  | { type: 'DRAFT_TENANCY_CONTRACT' }
  | { type: 'SIGN_TENANCY_CONTRACT' }
  | { type: 'COLLECT_CHEQUES_AND_DEPOSIT' }
  | { type: 'REGISTER_EJARI' }
  | { type: 'COMPLETE_DEWA_HANDOVER' }
  | { type: 'SIGN_RERA_FORMS_A_AND_B' }
  | { type: 'SIGN_FORM_F_MOU' }
  | { type: 'COMPLETE_AML_AND_DEPOSIT' }
  | { type: 'OBTAIN_DEVELOPER_NOC' }
  | { type: 'COMPLETE_DLD_TRANSFER' };

export type DealTransitionResult<T extends Deal = Deal> =
  | { ok: true; deal: T; fromStage: DealStage; toStage: DealStage }
  | { ok: false; error: string; deal: T };
