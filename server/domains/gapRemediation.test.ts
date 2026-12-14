import { describe, it, expect } from 'vitest';
import { DealClosingSaga } from './deal/deal.saga.oop';
import { assertTrakheesiPermitValid, maxAllowedRentIncreasePercent } from './tenancy/reraCalc.fp';
import { shouldClawbackToDiana } from './lead/leadClawback.fp';

describe('Phase 4: 7-Gap Remediation', () => {
  it('GAP-01: DealClosingSaga rolls back completed steps on failure', async () => {
    const log: string[] = [];
    const saga = new DealClosingSaga();
    await expect(
      saga.run([
        {
          name: 'step1',
          execute: async () => { log.push('exec1'); },
          compensate: async () => { log.push('comp1'); },
        },
        {
          name: 'step2',
          execute: async () => { throw new Error('BOOM'); },
          compensate: async () => { log.push('comp2'); },
        },
      ])
    ).rejects.toThrow('BOOM');
    expect(log).toEqual(['exec1', 'comp1']);
  });

  it('GAP-02 & GAP-05: validates Trakheesi permit and Decree 43 rent cap', () => {
    expect(() => assertTrakheesiPermitValid('')).toThrow(/TRAKHEESI/);
    expect(() => assertTrakheesiPermitValid('712345678')).not.toThrow();
    expect(maxAllowedRentIncreasePercent(95000, 100000)).toBe(0);
    expect(maxAllowedRentIncreasePercent(85000, 100000)).toBe(5);
    expect(maxAllowedRentIncreasePercent(50000, 100000)).toBe(20);
  });

  it('GAP-04: triggers 120-minute SLA clawback to Diana when untouched', () => {
    expect(shouldClawbackToDiana('2026-12-14T10:00:00Z', null, '2026-12-14T11:30:00Z')).toBe(false);
    expect(shouldClawbackToDiana('2026-12-14T10:00:00Z', null, '2026-12-14T12:05:00Z')).toBe(true);
    expect(
      shouldClawbackToDiana('2026-12-14T10:00:00Z', '2026-12-14T10:15:00Z', '2026-12-14T15:00:00Z')
    ).toBe(false);
  });
});
