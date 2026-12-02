import { describe, it, expect } from 'vitest';
import { reconcileEscrowBalances } from './escrowReconciliation.fp.js';

describe('escrowReconciliation.fp — Finance (DEPT-04) Escrow Reconciliation', () => {
  it('reconciles ledger deposits/disbursements against bank balance', () => {
    expect(
      reconcileEscrowBalances(
        [
          { type: 'DEPOSIT', amountAed: 150_000 },
          { type: 'DISBURSEMENT', amountAed: 50_000 },
        ],
        100_000,
      ),
    ).toEqual({
      ledgerBalanceAed: 100_000,
      bankBalanceAed: 100_000,
      varianceAed: 0,
      reconciled: true,
    });
  });
});
