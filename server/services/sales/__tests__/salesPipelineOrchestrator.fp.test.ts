import { describe, expect, it } from 'vitest';
import {
  calculateDubaiSalesFees,
  evaluateOffPlanOqoodGate,
  evaluateSecondaryMouGate,
  evaluateTrusteeTransferGate,
} from '../salesPipelineOrchestrator.fp';

describe('salesPipelineOrchestrator.fp', () => {
  it('calculates DLD 4%, Trustee fee + VAT, 10% MOU deposit, and 2% commission + 5% VAT', () => {
    const fees = calculateDubaiSalesFees(2000000);
    expect(fees).toEqual({
      salePriceAed: 2000000,
      dldTransferFeeAed: 80000,
      trusteeFeeAed: 4000,
      trusteeVatAed: 200,
      mouDepositAed: 200000,
      grossCommissionAed: 40000,
      commissionVatAed: 2000,
      totalCommissionPayableAed: 42000,
    });
  });

  it('enforces Secondary Sales Form A/B/F + 10% MOU deposit and Developer NOC gates', () => {
    expect(
      evaluateSecondaryMouGate({
        propertyId: 'p1',
        track: 'BUY_SELL_SECONDARY',
        salePriceAed: 1500000,
        formASigned: true,
        formBSigned: true,
        formFSigned: true,
        mouDepositCleared: true,
      }).passed,
    ).toBe(true);

    expect(
      evaluateTrusteeTransferGate({
        propertyId: 'p1',
        track: 'BUY_SELL_SECONDARY',
        salePriceAed: 1500000,
        developerNocNumber: 'NOC-DH2-8841',
        dldTransferReceiptNo: 'DLD-TR-9910',
      }).passed,
    ).toBe(true);
  });

  it('enforces Off-Plan RERA Escrow + SPA + Oqood gate', () => {
    const blocked = evaluateOffPlanOqoodGate({
      propertyId: 'p2',
      track: 'BUY_SELL_OFF_PLAN',
      salePriceAed: 1800000,
    });
    expect(blocked.passed).toBe(false);
    expect(blocked.blockers).toContain('RERA_ESCROW_ACCOUNT_REQUIRED');
    expect(blocked.blockers).toContain('OQOOD_REGISTRATION_REQUIRED');

    const passed = evaluateOffPlanOqoodGate({
      propertyId: 'p2',
      track: 'BUY_SELL_OFF_PLAN',
      salePriceAed: 1800000,
      reraEscrowAccountNo: 'ESC-DAMAC-001',
      spaSigned: true,
      oqoodCertificateNo: 'OQOOD-2026-441',
    });
    expect(passed.passed).toBe(true);
  });
});
