// server/domains/deal/deal.state.oop.ts (< 350 lines | AEG-042 & AEG-046)
export type DealKind = 'LEASING' | 'SALE';
export type DealStage = 'DRAFT' | 'OFFER_ACCEPTED' | 'CONTRACT_SIGNED' | 'ESCROW_OR_PDC_LOCKED' | 'CLOSED' | 'CANCELLED';

export interface DealStateSnapshot {
  readonly dealId: string;
  readonly kind: DealKind;
  readonly stage: DealStage;
  readonly amountAed: number;
  readonly chequesCount: number;
  readonly formSigned: boolean;
}

export type DealAction =
  | { readonly type: 'ACCEPT_OFFER'; readonly amountAed: number }
  | { readonly type: 'SIGN_RERA_FORM' }
  | { readonly type: 'LOCK_FUNDS'; readonly chequesCount: number }
  | { readonly type: 'COMPLETE_TRANSFER' }
  | { readonly type: 'CANCEL'; readonly reason: string };

interface IDealState {
  readonly stage: DealStage;
  handle(ctx: DealStateMachine, action: DealAction): DealStateSnapshot;
}

class DraftState implements IDealState {
  public readonly stage: DealStage = 'DRAFT';
  public handle(ctx: DealStateMachine, action: DealAction): DealStateSnapshot {
    if (action.type === 'CANCEL') return ctx.setState(new CancelledState(), { stage: 'CANCELLED' });
    if (action.type !== 'ACCEPT_OFFER' || action.amountAed <= 0) {
      throw new Error('DEAL_STATE_ERR:DRAFT_REQUIRES_POSITIVE_OFFER');
    }
    return ctx.setState(new OfferAcceptedState(), { stage: 'OFFER_ACCEPTED', amountAed: action.amountAed });
  }
}

class OfferAcceptedState implements IDealState {
  public readonly stage: DealStage = 'OFFER_ACCEPTED';
  public handle(ctx: DealStateMachine, action: DealAction): DealStateSnapshot {
    if (action.type === 'CANCEL') return ctx.setState(new CancelledState(), { stage: 'CANCELLED' });
    if (action.type !== 'SIGN_RERA_FORM') throw new Error('DEAL_STATE_ERR:MUST_SIGN_FORM_A_B_F_OR_TENANCY');
    return ctx.setState(new ContractSignedState(), { stage: 'CONTRACT_SIGNED', formSigned: true });
  }
}

class ContractSignedState implements IDealState {
  public readonly stage: DealStage = 'CONTRACT_SIGNED';
  public handle(ctx: DealStateMachine, action: DealAction): DealStateSnapshot {
    if (action.type === 'CANCEL') return ctx.setState(new CancelledState(), { stage: 'CANCELLED' });
    if (action.type !== 'LOCK_FUNDS' || action.chequesCount < 1) {
      throw new Error('DEAL_STATE_ERR:INVALID_PDC_OR_ESCROW_LOCK');
    }
    return ctx.setState(new FundsLockedState(), {
      stage: 'ESCROW_OR_PDC_LOCKED',
      chequesCount: action.chequesCount,
    });
  }
}

class FundsLockedState implements IDealState {
  public readonly stage: DealStage = 'ESCROW_OR_PDC_LOCKED';
  public handle(ctx: DealStateMachine, action: DealAction): DealStateSnapshot {
    if (action.type !== 'COMPLETE_TRANSFER') throw new Error('DEAL_STATE_ERR:LOCKED_DEAL_MUST_COMPLETE');
    return ctx.setState(new ClosedState(), { stage: 'CLOSED' });
  }
}

class ClosedState implements IDealState {
  public readonly stage: DealStage = 'CLOSED';
  public handle(): DealStateSnapshot {
    throw new Error('DEAL_STATE_ERR:TERMINAL_CLOSED_STATE');
  }
}

class CancelledState implements IDealState {
  public readonly stage: DealStage = 'CANCELLED';
  public handle(): DealStateSnapshot {
    throw new Error('DEAL_STATE_ERR:TERMINAL_CANCELLED_STATE');
  }
}

export class DealStateMachine {
  private current: DealStateSnapshot;
  private stateObj: IDealState;
  private readonly mementos: Array<{ readonly snap: DealStateSnapshot; readonly state: IDealState }> = [];

  constructor(initial: DealStateSnapshot) {
    this.current = Object.freeze({ ...initial });
    this.stateObj = new DraftState();
  }

  public get snapshot(): Readonly<DealStateSnapshot> {
    return this.current;
  }

  public dispatch(action: DealAction): Readonly<DealStateSnapshot> {
    this.mementos.push({ snap: this.current, state: this.stateObj });
    return this.stateObj.handle(this, action);
  }

  public setState(nextState: IDealState, patch: Partial<DealStateSnapshot>): DealStateSnapshot {
    this.stateObj = nextState;
    this.current = Object.freeze({ ...this.current, ...patch });
    return this.current;
  }

  public undo(): Readonly<DealStateSnapshot> {
    const prev = this.mementos.pop();
    if (prev) {
      this.current = prev.snap;
      this.stateObj = prev.state;
    }
    return this.current;
  }
}
