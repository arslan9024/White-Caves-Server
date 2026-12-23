/**
 * pdcLedger.service.ts — OOP service (AEG-046)
 *
 * PDC Cheque Lifecycle & Security Deposit Ledger.
 * Tracks post-dated cheques (1–4 cheques), triggers 7-day pre-deposit alerts,
 * and computes move-out security deposit reconciliations.
 */

import crypto from 'node:crypto';

export type ChequeStatus =
  | 'PENDING'
  | 'DEPOSITED'
  | 'CLEARED'
  | 'BOUNCED'
  | 'RETURNED';

export type PdcCheque = {
  chequeId: string;
  contractId: string;
  chequeNumber: string;
  bankName: string;
  amountAed: number;
  dueDateStr: string;
  status: ChequeStatus;
  clearedAt?: string;
  bouncedAt?: string;
};

export type DepositReconciliation = {
  contractId: string;
  securityDepositAed: number;
  deductions: { description: string; amountAed: number }[];
  totalDeductionsAed: number;
  refundAmountAed: number;
};

export type PdcAlert = {
  chequeId: string;
  contractId: string;
  chequeNumber: string;
  dueDate: string;
  daysUntilDue: number;
  amountAed: number;
};

export class PdcLedgerService {
  private cheques: Map<string, PdcCheque> = new Map();

  /** Register a new post-dated cheque for a contract */
  addCheque(
    contractId: string,
    chequeNumber: string,
    bankName: string,
    amountAed: number,
    dueDateStr: string,
  ): PdcCheque {
    const chequeId = crypto.randomUUID();
    const cheque: PdcCheque = {
      chequeId,
      contractId,
      chequeNumber,
      bankName,
      amountAed,
      dueDateStr,
      status: 'PENDING',
    };
    this.cheques.set(chequeId, cheque);
    return cheque;
  }

  /** Mark a cheque as deposited */
  markDeposited(chequeId: string): PdcCheque | undefined {
    const cheque = this.cheques.get(chequeId);
    if (!cheque) return undefined;
    cheque.status = 'DEPOSITED';
    return cheque;
  }

  /** Mark a cheque as cleared */
  markCleared(chequeId: string): PdcCheque | undefined {
    const cheque = this.cheques.get(chequeId);
    if (!cheque) return undefined;
    cheque.status = 'CLEARED';
    cheque.clearedAt = new Date().toISOString();
    return cheque;
  }

  /** Mark a cheque as bounced */
  markBounced(chequeId: string): PdcCheque | undefined {
    const cheque = this.cheques.get(chequeId);
    if (!cheque) return undefined;
    cheque.status = 'BOUNCED';
    cheque.bouncedAt = new Date().toISOString();
    return cheque;
  }

  /** Get all cheques for a contract */
  getContractCheques(contractId: string): PdcCheque[] {
    return [...this.cheques.values()].filter(
      (c: any) => c.contractId === contractId,
    );
  }

  /** Get all uncleared cheques (PENDING or DEPOSITED) */
  getUnclearedCheques(): PdcCheque[] {
    return [...this.cheques.values()].filter(
      (c) => c.status === 'PENDING' || c.status === 'DEPOSITED',
    );
  }

  /** Sum total AED of all uncleared cheques (PENDING or DEPOSITED) */
  getUnclearedChequesTotalAed(): number {
    const total = this.getUnclearedCheques().reduce(
      (sum, c) => sum + c.amountAed,
      0,
    );
    return parseFloat(total.toFixed(2));
  }

  /**
   * Return cheques with a due date within the next N days.
   * Default N = 7 (pre-deposit alert window).
   */
  getUpcomingAlerts(withinDays = 7, asOf?: Date): PdcAlert[] {
    const now = asOf ?? new Date();
    const alerts: PdcAlert[] = [];

    for (const cheque of this.cheques.values()) {
      if (cheque.status !== 'PENDING') continue;
      const due = new Date(cheque.dueDateStr);
      const msPerDay = 1000 * 60 * 60 * 24;
      const daysUntilDue = Math.ceil(
        (due.getTime() - now.getTime()) / msPerDay,
      );
      if (daysUntilDue >= 0 && daysUntilDue <= withinDays) {
        alerts.push({
          chequeId: cheque.chequeId,
          contractId: cheque.contractId,
          chequeNumber: cheque.chequeNumber,
          dueDate: cheque.dueDateStr,
          daysUntilDue,
          amountAed: cheque.amountAed,
        });
      }
    }
    return alerts.sort((a: any, b: any) => a.daysUntilDue - b.daysUntilDue);
  }

  /** Compute move-out security deposit reconciliation */
  reconcileDeposit(
    contractId: string,
    securityDepositAed: number,
    deductions: { description: string; amountAed: number }[],
  ): DepositReconciliation {
    const totalDeductionsAed = deductions.reduce(
      (sum: any, d: any) => sum + d.amountAed,
      0,
    );
    const refundAmountAed = Math.max(
      0,
      securityDepositAed - totalDeductionsAed,
    );
    return {
      contractId,
      securityDepositAed,
      deductions,
      totalDeductionsAed: parseFloat(totalDeductionsAed.toFixed(2)),
      refundAmountAed: parseFloat(refundAmountAed.toFixed(2)),
    };
  }
}

export const pdcLedgerService = new PdcLedgerService();
