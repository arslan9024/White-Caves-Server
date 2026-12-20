import { describe, expect, it } from 'vitest';
import { reconcileTrustLedger } from './trustLedger.fp';

describe('trustLedger.fp', () => {
  it('reconciles operating and client trust balances with zero variance', () => {
    const result = reconcileTrustLedger(
      [
        { accountType: 'OPERATING', amountAed: 50000, direction: 'CREDIT' },
        { accountType: 'CLIENT_TRUST', amountAed: 20000, direction: 'CREDIT' },
        { accountType: 'CLIENT_TRUST', amountAed: 5000, direction: 'DEBIT' },
      ],
      15000
    );
    expect(result.operatingBalanceAed).toBe(50000);
    expect(result.clientTrustBalanceAed).toBe(15000);
    expect(result.zeroVariance).toBe(true);
  });

  it('flags non-zero variance when expected trust balance differs', () => {
    const result = reconcileTrustLedger(
      [{ accountType: 'CLIENT_TRUST', amountAed: 10000, direction: 'CREDIT' }],
      12000
    );
    expect(result.zeroVariance).toBe(false);
  });
});
