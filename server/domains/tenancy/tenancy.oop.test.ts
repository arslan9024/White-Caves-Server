import { describe, it, expect } from 'vitest';
import { TenancyAggregate } from './tenancy.oop';

describe('TenancyAggregate', () => {
  const baseSnapshot = {
    contractId: 'TC-001',
    propertyId: 'PROP-101',
    tenantLeadId: 'LEAD-T1',
    landlordLeadId: 'LEAD-L1',
    annualRentAed: 120000,
    leaseStartIso: '2026-01-01T00:00:00Z',
    leaseEndIso: '2027-01-01T00:00:00Z',
    cheques: [
      { chequeNumber: 'CHQ-1', amountAed: 60000, dueDateIso: '2026-01-01', status: 'PENDING' as const },
      { chequeNumber: 'CHQ-2', amountAed: 60000, dueDateIso: '2026-07-01', status: 'PENDING' as const },
    ],
    renewalNoticeSentIso: null,
  };

  it('enforces >= 90-day RERA renewal notice', () => {
    const agg = new TenancyAggregate(baseSnapshot);
    expect(() => agg.recordRenewalNotice('2026-11-15T00:00:00Z')).toThrow(/RERA_90_DAY_NOTICE_VIOLATION/);
    const updated = agg.recordRenewalNotice('2026-09-01T00:00:00Z');
    expect(updated.renewalNoticeSentIso).toBe('2026-09-01T00:00:00Z');
  });

  it('tracks PDC cheque lifecycle and blocks mutating cleared cheques', () => {
    const agg = new TenancyAggregate(baseSnapshot);
    agg.transitionCheque('CHQ-1', 'CLEARED');
    expect(agg.outstandingBalanceAed()).toBe(60000);
    expect(() => agg.transitionCheque('CHQ-1', 'BOUNCED')).toThrow(/CLEARED_CHEQUE_IMMUTABLE/);
  });
});
