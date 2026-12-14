// server/domains/tenancy/tenancy.oop.ts (< 350 lines | AEG-042 & AEG-046)
export type PdcChequeStatus = 'PENDING' | 'DEPOSITED' | 'CLEARED' | 'BOUNCED';

export interface PdcCheque {
  readonly chequeNumber: string;
  readonly amountAed: number;
  readonly dueDateIso: string;
  readonly status: PdcChequeStatus;
}

export interface TenancySnapshot {
  readonly contractId: string;
  readonly propertyId: string;
  readonly tenantLeadId: string;
  readonly landlordLeadId: string;
  readonly annualRentAed: number;
  readonly leaseStartIso: string;
  readonly leaseEndIso: string;
  readonly cheques: readonly PdcCheque[];
  readonly renewalNoticeSentIso: string | null;
}

const MS_PER_DAY = 86_400_000;
const RERA_MIN_NOTICE_DAYS = 90;

export class TenancyAggregate {
  private state: TenancySnapshot;

  constructor(initial: TenancySnapshot) {
    this.state = Object.freeze({
      ...initial,
      cheques: Object.freeze([...initial.cheques]),
    });
  }

  public get snapshot(): Readonly<TenancySnapshot> {
    return this.state;
  }

  /** Enforce RERA >= 90-day renewal/rent-change notice before leaseEndIso. */
  public recordRenewalNotice(noticeDateIso: string): Readonly<TenancySnapshot> {
    const noticeMs = Date.parse(noticeDateIso);
    const endMs = Date.parse(this.state.leaseEndIso);
    if (Number.isNaN(noticeMs) || Number.isNaN(endMs)) {
      throw new Error('TENANCY_ERR:INVALID_DATE');
    }
    const daysBeforeEnd = Math.floor((endMs - noticeMs) / MS_PER_DAY);
    if (daysBeforeEnd < RERA_MIN_NOTICE_DAYS) {
      throw new Error(
        `TENANCY_ERR:RERA_90_DAY_NOTICE_VIOLATION (${daysBeforeEnd}d < ${RERA_MIN_NOTICE_DAYS}d)`
      );
    }
    this.state = Object.freeze({
      ...this.state,
      renewalNoticeSentIso: noticeDateIso,
    });
    return this.state;
  }

  public transitionCheque(
    chequeNumber: string,
    nextStatus: PdcChequeStatus
  ): Readonly<TenancySnapshot> {
    let found = false;
    const updated = this.state.cheques.map((cheque) => {
      if (cheque.chequeNumber !== chequeNumber) return cheque;
      found = true;
      if (cheque.status === 'CLEARED' && nextStatus !== 'CLEARED') {
        throw new Error(`TENANCY_ERR:CLEARED_CHEQUE_IMMUTABLE_${chequeNumber}`);
      }
      return Object.freeze({ ...cheque, status: nextStatus });
    });
    if (!found) {
      throw new Error(`TENANCY_ERR:CHEQUE_NOT_FOUND_${chequeNumber}`);
    }
    this.state = Object.freeze({ ...this.state, cheques: Object.freeze(updated) });
    return this.state;
  }

  public outstandingBalanceAed(): number {
    return this.state.cheques
      .filter((c) => c.status !== 'CLEARED')
      .reduce((sum, c) => sum + c.amountAed, 0);
  }
}
