import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_COMMISSION_SLABS,
  validateCommissionSlabs,
  calculateFlatSlabPayout,
  calculateProgressiveSlabPayout,
  simulateCommissionSlab,
  slabsDifferFromDefault,
  type CommissionSlabTier,
} from '../../../shared/contracts/commissionSlab.fp.js';

describe('commissionSlab.fp — Pure FP Commission Slab Engine', () => {
  it('validates the default 5-tier UAE brokerage slabs', () => {
    const res = validateCommissionSlabs(DEFAULT_COMMISSION_SLABS);
    expect(res.valid).toBe(true);
    expect(res.errors).toHaveLength(0);
  });

  it('rejects overlapping slabs, gaps, and non-terminal open-ended slabs', () => {
    const overlapping: CommissionSlabTier[] = [
      { minAed: 1, maxAed: 25_000, agentSharePercent: 50 },
      { minAed: 25_000, maxAed: null, agentSharePercent: 55 },
    ];
    expect(validateCommissionSlabs(overlapping).valid).toBe(false);

    const gapped: CommissionSlabTier[] = [
      { minAed: 1, maxAed: 25_000, agentSharePercent: 50 },
      { minAed: 30_000, maxAed: null, agentSharePercent: 55 },
    ];
    expect(validateCommissionSlabs(gapped).valid).toBe(false);

    const earlyNull: CommissionSlabTier[] = [
      { minAed: 1, maxAed: null, agentSharePercent: 50 },
      { minAed: 25_001, maxAed: 50_000, agentSharePercent: 55 },
    ];
    expect(validateCommissionSlabs(earlyNull).valid).toBe(false);
  });

  it('computes FLAT payouts accurately across all 5 AED brackets', () => {
    expect(calculateFlatSlabPayout(20_000).effectiveAgentPercent).toBe(50);
    expect(calculateFlatSlabPayout(20_000).agentPayoutAed).toBe(10_000);

    expect(calculateFlatSlabPayout(40_000).effectiveAgentPercent).toBe(55);
    expect(calculateFlatSlabPayout(40_000).agentPayoutAed).toBe(22_000);

    expect(calculateFlatSlabPayout(60_000).effectiveAgentPercent).toBe(60);
    expect(calculateFlatSlabPayout(60_000).agentPayoutAed).toBe(36_000);

    expect(calculateFlatSlabPayout(90_000).effectiveAgentPercent).toBe(65);
    expect(calculateFlatSlabPayout(90_000).agentPayoutAed).toBe(58_500);

    expect(calculateFlatSlabPayout(120_000).effectiveAgentPercent).toBe(70);
    expect(calculateFlatSlabPayout(120_000).agentPayoutAed).toBe(84_000);
  });

  it('computes PROGRESSIVE (marginal) payouts across all 5 AED brackets', () => {
    // 120,000 GCI:
    // 25k @ 50% = 12,500
    // 25k @ 55% = 13,750
    // 25k @ 60% = 15,000
    // 25k @ 65% = 16,250
    // 20k @ 70% = 14,000
    // Total = 71,500 (59.58%)
    const sim = calculateProgressiveSlabPayout(120_000);
    expect(sim.agentPayoutAed).toBe(71_500);
    expect(sim.houseShareAed).toBe(48_500);
    expect(sim.breakdown).toHaveLength(5);
    expect(sim.effectiveAgentPercent).toBeCloseTo(59.58, 2);
  });

  it('dispatches mode cleanly via simulateCommissionSlab', () => {
    const prog = simulateCommissionSlab(60_000, DEFAULT_COMMISSION_SLABS, 'PROGRESSIVE');
    const flat = simulateCommissionSlab(60_000, DEFAULT_COMMISSION_SLABS, 'FLAT');
    expect(prog.mode).toBe('PROGRESSIVE');
    expect(flat.mode).toBe('FLAT');
    expect(prog.agentPayoutAed).toBe(32_250); // 12,500 + 13,750 + 6,000
    expect(flat.agentPayoutAed).toBe(36_000);
  });

  it('detects when custom slabs differ from default preset', () => {
    expect(slabsDifferFromDefault(DEFAULT_COMMISSION_SLABS)).toBe(false);
    const custom: CommissionSlabTier[] = [
      { minAed: 1, maxAed: 50_000, agentSharePercent: 55 },
      { minAed: 50_001, maxAed: null, agentSharePercent: 70 },
    ];
    expect(slabsDifferFromDefault(custom)).toBe(true);
  });

  it('keeps Server and Frontend shared/contracts/commissionSlab.fp.ts identical', () => {
    const serverPath = path.resolve(process.cwd(), 'shared/contracts/commissionSlab.fp.ts');
    const frontendPath = path.resolve(
      process.cwd(),
      '../White-Caves-Frontend/shared/contracts/commissionSlab.fp.ts'
    );
    if (fs.existsSync(frontendPath)) {
      const serverSrc = fs.readFileSync(serverPath, 'utf8');
      const frontendSrc = fs.readFileSync(frontendPath, 'utf8');
      expect(serverSrc).toBe(frontendSrc);
    }
  });
});
