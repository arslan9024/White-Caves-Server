import { describe, it, expect } from 'vitest';
import {
  aggregateFunnelMetrics,
  calculateLeadPriority,
  isSlaClawbackDue,
} from './leadFunnelMath.fp.js';
import { evaluateDealClosureGate } from './dealGate.fp.js';

describe('leadFunnelMath.fp & dealGate.fp', () => {
  it('prioritizes WARM leads with blue tick and fresh reply', () => {
    const score = calculateLeadPriority({
      stage: 'WARM',
      hasBlueTick: true,
      hasReplied: true,
      minutesSinceLastTouch: 10,
      budgetAed: 95000,
    });
    expect(score).toBe(100);
  });

  it('triggers 120-min SLA clawback only for WARM leads >= 120 mins', () => {
    expect(isSlaClawbackDue('WARM', 120)).toBe(true);
    expect(isSlaClawbackDue('WARM', 119)).toBe(false);
    expect(isSlaClawbackDue('COLD', 180)).toBe(false);
  });

  it('aggregates funnel conversion percentages accurately', () => {
    const res = aggregateFunnelMetrics({
      iceCold: 1000,
      cold: 200,
      warm: 70,
      hot: 28,
      dealsClosed: 7,
    });
    expect(res.contactToColdPct).toBe(20);
    expect(res.coldToWarmPct).toBe(35);
    expect(res.warmToHotPct).toBe(40);
    expect(res.hotToDealPct).toBe(25);
    expect(res.endToEndPct).toBe(0.7);
  });

  it('enforces DLD/Ejari, 5% VAT, and PDC clearance on deal closure', () => {
    const blocked = evaluateDealClosureGate({
      hasSignedContract: true,
      hasPdcCleared: false,
      hasVat5PctAccounted: true,
      dldOrEjariId: null,
    });
    expect(blocked.allowed).toBe(false);
    expect(blocked.missingRequirements).toContain('PDC_LEDGER_CLEARANCE');
    expect(blocked.missingRequirements).toContain('DLD_OR_EJARI_REFERENCE');

    const allowed = evaluateDealClosureGate({
      hasSignedContract: true,
      hasPdcCleared: true,
      hasVat5PctAccounted: true,
      dldOrEjariId: 'EJARI-2026-001',
    });
    expect(allowed.allowed).toBe(true);
  });
});
