import { describe, it, expect } from 'vitest';
import { dealClosingOrchestrator } from './dealClosingOrchestrator.service.js';

describe('DealClosingOrchestratorService', () => {
  it('atomically generates Ejari overlay ref, 4 PDCs, and 5% FTA VAT invoice', () => {
    const result = dealClosingOrchestrator.closeDealAtomically({
      dealId: 'DEAL-101',
      contractId: 'CTR-2026-01',
      tenantName: 'Test Tenant',
      landlordName: 'Test Landlord',
      cluster: 'Vardon',
      annualRentAed: 120000,
      commissionAed: 6000,
      chequeCount: 4,
      firstChequeDateStr: '2026-12-15',
      bankName: 'Emirates NBD',
    });

    expect(result.tenancyOverlayRef).toContain('EJARI-CTR-2026-01');
    expect(result.cheques).toHaveLength(4);
    expect(result.cheques[0].amountAed).toBe(30000);
    expect(result.vatInvoice.vatAmountAed).toBe(300);
    expect(result.vatInvoice.totalAed).toBe(6520);
  });
});
