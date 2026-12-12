import { describe, it, expect } from 'vitest';
import { evaluateFormAMandate } from '../inventory/formAMandate.fp.js';
import { reconcileTrustLedger } from '../compliance/trustLedger.fp.js';

describe('Phase 2-3 FP Modules (Points 30, 47)', () => {
  it('computes Form A mandate status and statutory commission tiers', () => {
    const now = new Date('2026-12-12T00:00:00Z');
    expect(
      evaluateFormAMandate({
        dealType: 'SALE',
        priceOrAnnualRentAed: 2_000_000,
        signedAtIso: '2026-12-01T00:00:00Z',
        expiresAtIso: '2026-12-22T00:00:00Z',
        now,
      })
    ).toEqual({ isActive: true, daysRemaining: 10, commissionAed: 40_000 });

    expect(
      evaluateFormAMandate({
        dealType: 'LEASE',
        priceOrAnnualRentAed: 80_000,
        signedAtIso: '2026-12-01T00:00:00Z',
        expiresAtIso: '2026-12-22T00:00:00Z',
        now,
      }).commissionAed
    ).toBe(5_000);
  });

  it('reconciles operating vs client trust balances with zero-variance check', () => {
    const res = reconcileTrustLedger(
      [
        { accountType: 'OPERATING', amountAed: 50_000, direction: 'CREDIT' },
        { accountType: 'CLIENT_TRUST', amountAed: 100_000, direction: 'CREDIT' },
        { accountType: 'CLIENT_TRUST', amountAed: 20_000, direction: 'DEBIT' },
      ],
      80_000
    );
    expect(res).toEqual({
      operatingBalanceAed: 50_000,
      clientTrustBalanceAed: 80_000,
      zeroVariance: true,
    });
  });
});
