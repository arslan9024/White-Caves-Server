import { describe, expect, it } from 'vitest';
import {
  calculateCommissionSplit,
  calculateFtaVat,
  calculateReraDecree43Increase,
  detectPrivateFieldLeaksInText,
  maskPrivatePropertyFields,
  scoreTenantUnitMatch,
} from '../dubaiRealEstate.fp';

describe('shared/domain/dubaiRealEstate.fp', () => {
  it('computes 5% UAE FTA VAT', () => {
    expect(calculateFtaVat(10000)).toEqual({ subtotalAed: 10000, vatAed: 500, totalAed: 10500 });
  });

  it('computes RERA Decree 43 rent increase caps', () => {
    expect(calculateReraDecree43Increase(100000, 105000).maxIncreasePct).toBe(0);
    expect(calculateReraDecree43Increase(85000, 100000).maxIncreasePct).toBe(5);
    expect(calculateReraDecree43Increase(75000, 100000).maxIncreasePct).toBe(10);
    expect(calculateReraDecree43Increase(65000, 100000).maxIncreasePct).toBe(15);
    expect(calculateReraDecree43Increase(50000, 100000).maxIncreasePct).toBe(20);
  });

  it('computes commission split', () => {
    expect(calculateCommissionSplit(10000, 0.6)).toEqual({
      totalAed: 10000,
      agentShareAed: 6000,
      brokerageShareAed: 4000,
    });
  });

  it('masks AEG-043-P private fields and detects text leaks', () => {
    const masked = maskPrivatePropertyFields({
      id: 'u1',
      title: 'DH2 3BR',
      doorNumber: '14A',
      plotNumber: 'P-99',
      sdNumber: 'SD-1',
      municipalityNo: 'M-2',
      dewaPremiseNo: '123456789',
      landlordPhone: '+971500000000',
    });
    expect(masked).toEqual({ id: 'u1', title: 'DH2 3BR' });
    expect(detectPrivateFieldLeaksInText('DEWA Premise No: 1234567890, Plot #44')).toEqual([
      'plotNumber',
      'dewaPremiseNo',
    ]);
  });

  it('scores tenant-unit match', () => {
    expect(
      scoreTenantUnitMatch(
        { maxBudgetAed: 120000, bedrooms: 3, community: 'DAMAC Hills 2' },
        { annualRentAed: 115000, bedrooms: 3, community: 'DAMAC Hills 2' },
      ),
    ).toBe(100);
  });
});
