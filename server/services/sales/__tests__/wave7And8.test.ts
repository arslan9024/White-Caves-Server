import { describe, expect, it } from 'vitest';
import { DubaiRestAdapterService } from '../dubaiRestAdapter.service';
import { evaluateZohoVatClearance } from '../secondarySalesZohoSync.fp';
import { evaluateOffPlanTransition } from '../../../../shared/domain/offPlanSalesGate.fp';
import type { OffPlanSaleDealDto } from '../../../../shared/contracts/offPlanSales.types';

describe('Wave 7 & Wave 8 Sales Integrations', () => {
  it('DubaiRestAdapterService fails closed when unconfigured', async () => {
    const adapter = new DubaiRestAdapterService('');
    const res = await adapter.verifyContractF('F-2026-991');
    expect(res.ok).toBe(false);
    expect(res.status).toBe('UNAVAILABLE');
  });

  it('evaluateZohoVatClearance computes 5% VAT and 9% corporate tax reserve', () => {
    const cleared = evaluateZohoVatClearance({
      dealNumber: 'WC-SEC-2026-0001',
      commissionAed: 100_000,
      zohoInvoiceId: 'INV-1001',
      paidInFull: true,
    });
    expect(cleared.ok).toBe(true);
    expect(cleared.status).toBe('CLEARED');
    expect(cleared.data?.vat5PctAed).toBe(5_000);
    expect(cleared.data?.corporateTax9PctReserveAed).toBe(9_000);
    expect(cleared.data?.netCommissionAed).toBe(91_000);
  });

  it('evaluateOffPlanTransition enforces SPA, Oqood 4%, and escrow milestones', () => {
    const baseDeal: OffPlanSaleDealDto = {
      id: 'op-1',
      dealNumber: 'WC-OP-2026-0001',
      businessActivity: 'OFF_PLAN_PRIMARY',
      supervisorActorCode: 'SUP-OP-06',
      stage: 'DEVELOPER_SPA_SIGNED',
      developerName: 'Emaar',
      projectName: 'Bayview',
      unitNumber: '1205',
      agreedPriceAed: 4_120_000,
      oqood4PctPaid: false,
      spaSigned: true,
      escrowMilestonesCompleted: 0,
      escrowMilestonesTotal: 4,
    };
    const allowed = evaluateOffPlanTransition(baseDeal, 'OQOOD_4PCT_DLD_REGISTERED');
    expect(allowed.ok).toBe(true);

    const blocked = evaluateOffPlanTransition(
      { ...baseDeal, stage: 'OQOOD_4PCT_DLD_REGISTERED' },
      'ESCROW_MILESTONES_ACTIVE',
    );
    expect(blocked.ok).toBe(false);
  });
});
