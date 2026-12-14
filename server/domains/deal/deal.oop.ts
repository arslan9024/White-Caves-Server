// server/domains/deal/deal.oop.ts (< 350 lines | AEG-042 & AEG-046)
import {
  canRenderDldPdfOverlay,
  getPendingManualApprovalStep,
  type DealApprovalState,
  type DealTrack,
} from './deal.fp';

export interface DealSnapshot extends DealApprovalState {
  readonly dealId: string;
  readonly status: 'DRAFT' | 'PENDING_APPROVAL' | 'READY_FOR_DLD' | 'COMPLETED';
}

export interface DealEvent {
  readonly type: 'STEP_APPROVED' | 'DEAL_COMPLETED';
  readonly dealId: string;
  readonly step?: string;
}

export class DealAggregate {
  private state: DealSnapshot;
  private readonly outbox: DealEvent[] = [];

  constructor(dealId: string, track: DealTrack) {
    this.state = Object.freeze({
      dealId,
      track,
      formASigned: false,
      formBSigned: false,
      formFSellerSigned: false,
      formFBuyerSigned: false,
      tenancyTenantSigned: false,
      tenancyLandlordSigned: false,
      vatCleared: false,
      status: 'DRAFT',
    });
  }

  public get snapshot(): Readonly<DealSnapshot> {
    return this.state;
  }

  public approveStep(
    step:
      | 'FORM_A'
      | 'FORM_B'
      | 'FORM_F_SELLER'
      | 'FORM_F_BUYER'
      | 'TENANCY_TENANT'
      | 'TENANCY_LANDLORD'
      | 'VAT_CLEARED'
  ): Readonly<DealSnapshot> {
    if (this.state.status === 'COMPLETED') {
      throw new Error('DEAL_ERR:COMPLETED_DEAL_IMMUTABLE');
    }
    const next: DealSnapshot = {
      ...this.state,
      formASigned: step === 'FORM_A' ? true : this.state.formASigned,
      formBSigned: step === 'FORM_B' ? true : this.state.formBSigned,
      formFSellerSigned: step === 'FORM_F_SELLER' ? true : this.state.formFSellerSigned,
      formFBuyerSigned: step === 'FORM_F_BUYER' ? true : this.state.formFBuyerSigned,
      tenancyTenantSigned: step === 'TENANCY_TENANT' ? true : this.state.tenancyTenantSigned,
      tenancyLandlordSigned: step === 'TENANCY_LANDLORD' ? true : this.state.tenancyLandlordSigned,
      vatCleared: step === 'VAT_CLEARED' ? true : this.state.vatCleared,
      status: 'PENDING_APPROVAL',
    };
    this.state = Object.freeze({
      ...next,
      status: canRenderDldPdfOverlay(next) ? 'READY_FOR_DLD' : 'PENDING_APPROVAL',
    });
    return this.state;
  }

  public completeDeal(): Readonly<DealSnapshot> {
    const pending = getPendingManualApprovalStep(this.state);
    if (pending) {
      throw new Error(`DEAL_ERR:BLOCKED_BY_${pending}`);
    }
    this.state = Object.freeze({ ...this.state, status: 'COMPLETED' });
    this.outbox.push({ type: 'DEAL_COMPLETED', dealId: this.state.dealId });
    return this.state;
  }

  public pullEvents(): readonly DealEvent[] {
    return this.outbox.splice(0, this.outbox.length);
  }
}
