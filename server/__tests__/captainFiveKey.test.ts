import { describe, it, expect } from 'vitest';
import {
  computeCaptainPromotionProgress,
  evaluateFiveKeyMatch,
  resolveDealRouting,
} from '../services/captain/captainFiveKey.fp.js';

describe('AEGIS V6.0 Captain 5-Key Unlocker & Deal Routing', () => {
  const sampleRecord = {
    id: 'prop-dh2-1',
    dewaPremiseNo: 'DEWA-998877',
    unitNumber: 'V-104',
    clusterName: 'Vardon',
    clusterNumber: 'CL-03',
    municipalityNo: 'MUNI-4455',
    registrationNo: 'REG-4455',
    ownerMobile: '+971501234567',
    occupancyStatus: 'VACANT',
  };

  it('unlocks ownerMobile only on exact 5-key match (normalized)', () => {
    const res = evaluateFiveKeyMatch(
      {
        dewaPremiseNo: 'dewa 998877',
        unitNumber: 'v104',
        clusterName: 'VARDON',
        clusterNumber: 'cl03',
        municipalityOrRegNo: 'MUNI-4455',
      },
      sampleRecord,
    );

    expect(res.verified).toBe(true);
    expect(res.payload?.ownerMobile).toBe('+971501234567');
    expect(res.payload?.xpAwarded).toBeGreaterThan(0);
  });

  it('fails closed without leaking which field mismatched or any owner data', () => {
    const res = evaluateFiveKeyMatch(
      {
        dewaPremiseNo: 'DEWA-998877',
        unitNumber: 'V-104',
        clusterName: 'Vardon',
        clusterNumber: 'CL-03',
        municipalityOrRegNo: 'WRONG-KEY',
      },
      sampleRecord,
    );

    expect(res.verified).toBe(false);
    expect(res.error).toBe('FIVE_KEY_VERIFICATION_FAILED');
    expect(res.payload).toBeNull();
    expect('failedFields' in res).toBe(false);
  });

  it('routes Leasing to Daisy (SUP-LS) and Sales to Sales Supervisor (SUP-SL)', () => {
    const rent = resolveDealRouting('AVAILABLE_FOR_RENT');
    expect(rent.supervisorCode).toBe('SUP-LS');
    expect(rent.supervisorName).toBe('Daisy');
    expect(rent.nextTemperature).toBe('WARM');
    expect(rent.incrementWarmKpi).toBe(true);

    const sale = resolveDealRouting('AVAILABLE_FOR_SALE');
    expect(sale.supervisorCode).toBe('SUP-SL');
    expect(sale.supervisorName).toBe('Sales Supervisor');
    expect(sale.nextTemperature).toBe('WARM');
    expect(sale.incrementWarmKpi).toBe(true);

    const none = resolveDealRouting('NOT_AVAILABLE');
    expect(none.supervisorCode).toBeNull();
    expect(none.nextTemperature).toBe('COLD');
    expect(none.incrementWarmKpi).toBe(false);
  });

  it('computes 50/50 -> 70/30 promotion progress at 3 Hunters + 10,000 AED/mo', () => {
    const acting = computeCaptainPromotionProgress(1, 5000);
    expect(acting.isSquadCaptainEligible).toBe(false);
    expect(acting.currentSplit).toBe(0.5);

    const promoted = computeCaptainPromotionProgress(3, 10000);
    expect(promoted.isSquadCaptainEligible).toBe(true);
    expect(promoted.currentSplit).toBe(0.7);
  });
});
