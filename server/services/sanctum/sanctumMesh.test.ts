import { describe, expect, it } from 'vitest';
import { generateSanctumMeshSpecs, SANCTUM_TIER_COUNTS } from './sanctumTreeMath.fp.js';
import { resolveTargetRoute, validateDelegationStep } from './sanctumRouter.fp.js';
import { evaluateAiGuardrail, sanitizeSanctumPayload } from './aiGuardrail.fp.js';

describe('AICC-Sanctum 5-Tier Sovereign Mesh (13,081 Nodes)', () => {
  it('generates exact 1 + 12 + 108 + 1296 + 11664 = 13081 nodes', () => {
    const specs = generateSanctumMeshSpecs();
    expect(specs.length).toBe(SANCTUM_TIER_COUNTS.TOTAL);
    expect(specs.filter((n) => n.tier === 'ZOE')).toHaveLength(1);
    expect(specs.filter((n) => n.tier === 'DIRECTOR')).toHaveLength(12);
    expect(specs.filter((n) => n.tier === 'MANAGER')).toHaveLength(108);
    expect(specs.filter((n) => n.tier === 'AMGR')).toHaveLength(1296);
    expect(specs.filter((n) => n.tier === 'SUPERVISOR')).toHaveLength(11664);

    const zoe = specs.find((n) => n.nodeCode === 'ZOE-001');
    const linda = specs.find((n) => n.nodeCode === 'SUP-01-01-01-01');
    const salesSup = specs.find((n) => n.nodeCode === 'SUP-02-01-01-01');
    expect(zoe?.status).toBe('ACTIVE');
    expect(linda?.status).toBe('ACTIVE');
    expect(salesSup?.status).toBe('DORMANT');
  });

  it('enforces strict top-down delegation and rejects skipped tiers without override', () => {
    expect(validateDelegationStep('ZOE', 'DIRECTOR').allowed).toBe(true);
    expect(validateDelegationStep('DIRECTOR', 'MANAGER').allowed).toBe(true);
    expect(validateDelegationStep('ZOE', 'SUPERVISOR', false).allowed).toBe(false);
    expect(validateDelegationStep('ZOE', 'SUPERVISOR', true).allowed).toBe(true);
    expect(validateDelegationStep('SUPERVISOR', 'ZOE').allowed).toBe(false);

    const route = resolveTargetRoute('DAMAC Hills 2 viewing', 'WEB_BOOK_VIEWING');
    expect(route.supervisorCode).toBe('SUP-01-01-01-02');
  });

  it('blocks unauthorized commitments and strips sensitive PII', () => {
    expect(evaluateAiGuardrail('We guarantee discount of 50%').status).toBe('BLOCKED');
    expect(evaluateAiGuardrail('Schedule viewing at DAMAC Hills 2').status).toBe('PASS');

    const clean = sanitizeSanctumPayload({
      clientName: 'Ali',
      doorNumber: '12A',
      plotNumber: 'P-99',
      dewaPremiseNo: '123456',
    });
    expect(clean.clientName).toBe('Ali');
    expect(clean.doorNumber).toBe('[REDACTED]');
    expect(clean.plotNumber).toBe('[REDACTED]');
    expect(clean.dewaPremiseNo).toBe('[REDACTED]');
  });
});
