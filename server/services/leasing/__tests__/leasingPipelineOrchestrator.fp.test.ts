import { describe, expect, it } from 'vitest';
import {
  calculateLeasingCommission,
  calculateSecurityDeposit,
  evaluateFtaInvoiceGate,
  evaluateKeyHandoverGate,
  evaluateOfferApprovalGate,
  evaluatePublishGate,
  promoteLeadTemperature,
} from '../leasingPipelineOrchestrator.fp';

describe('leasingPipelineOrchestrator.fp', () => {
  it('calculates 5% unfurnished and 10% furnished security deposits', () => {
    expect(calculateSecurityDeposit({ annualRentAed: 120000, furnished: false })).toEqual({
      depositPercent: 5,
      securityDepositAed: 6000,
    });
    expect(calculateSecurityDeposit({ annualRentAed: 120000, furnished: true })).toEqual({
      depositPercent: 10,
      securityDepositAed: 12000,
    });
  });

  it('enforces AED 5,000 minimum leasing commission + 5% UAE VAT', () => {
    expect(calculateLeasingCommission(80000)).toEqual({
      grossCommissionAed: 5000,
      vatAmountAed: 250,
      netTotalPayableAed: 5250,
    });
    expect(calculateLeasingCommission(200000)).toEqual({
      grossCommissionAed: 10000,
      vatAmountAed: 500,
      netTotalPayableAed: 10500,
    });
  });

  it('promotes lead temperature only on WhatsApp READ_BLUE_TICKS', () => {
    expect(promoteLeadTemperature('ICE_COLD', 'DELIVERED')).toBe('ICE_COLD');
    expect(promoteLeadTemperature('ICE_COLD', 'READ_BLUE_TICKS')).toBe('COLD');
    expect(promoteLeadTemperature('COLD', 'READ_BLUE_TICKS')).toBe('WARM');
  });

  it('enforces Stage 2 publish gate (Title Deed + Trakheesi + QR + Masking)', () => {
    const blocked = evaluatePublishGate({ propertyId: 'p1', isMasked: false });
    expect(blocked.passed).toBe(false);
    expect(blocked.blockers).toContain('TITLE_DEED_VERIFICATION_REQUIRED');
    expect(blocked.blockers).toContain('TRAKHEESI_QR_CODE_REQUIRED');

    const passed = evaluatePublishGate(
      {
        propertyId: 'p1',
        titleDeedNo: 'TD-99881',
        titleDeedVerifiedAt: '2026-12-01T00:00:00Z',
        trakheesiPermitNo: '71234-2026',
        trakheesiExpiryDate: '2027-06-01T00:00:00Z',
        trakheesiQrCodeUrl: 'https://dld.gov.ae/qr/71234',
        isMasked: true,
      },
      new Date('2026-12-19T00:00:00Z'),
    );
    expect(passed.passed).toBe(true);
    expect(passed.blockers).toEqual([]);
  });

  it('enforces Stage 6 dual-party offer approval, Stage 7 handover, and Stage 8 FTA gates', () => {
    expect(
      evaluateOfferApprovalGate({
        propertyId: 'p1',
        tenantApprovedAt: '2026-12-19T10:00:00Z',
      }).passed,
    ).toBe(false);

    expect(
      evaluateOfferApprovalGate({
        propertyId: 'p1',
        tenantApprovedAt: '2026-12-19T10:00:00Z',
        landlordApprovedAt: '2026-12-19T11:00:00Z',
      }).passed,
    ).toBe(true);

    expect(
      evaluateKeyHandoverGate({
        propertyId: 'p1',
        ejariNumber: 'EJ-2026-001',
        dewaActivationNumber: 'DEWA-8812',
      }).passed,
    ).toBe(true);

    expect(
      evaluateFtaInvoiceGate({
        propertyId: 'p1',
        invoiceNumber: 'WC-00042',
        companyTrnNumber: '100456789000003',
      }).passed,
    ).toBe(true);
  });
});
