import { describe, it, expect } from 'vitest';
import { hasViewingConflict } from '../leasing/viewingConflictGuard.fp.js';
import { evaluateDealCloseGate } from '../compliance/dealStageGate.fp.js';
import { checkAiCommitmentGuardrail } from '../security/aiGuardrail.fp.js';

describe('Phase 2-6 FP Guards (Points 31, 51, 86)', () => {
  it('enforces 15-minute travel buffer between different DH2 clusters', () => {
    const existing = [
      { startIso: '2026-12-13T10:00:00Z', endIso: '2026-12-13T10:30:00Z', cluster: 'Vardon' },
    ];
    expect(
      hasViewingConflict(existing, {
        startIso: '2026-12-13T10:40:00Z',
        endIso: '2026-12-13T11:10:00Z',
        cluster: 'Primrose',
      })
    ).toBe(true);
    expect(
      hasViewingConflict(existing, {
        startIso: '2026-12-13T10:45:00Z',
        endIso: '2026-12-13T11:15:00Z',
        cluster: 'Primrose',
      })
    ).toBe(false);
  });

  it('blocks CLOSED_WON when commission invoice, KYC, or signed contract is missing', () => {
    expect(
      evaluateDealCloseGate({
        hasCommissionInvoice: true,
        kycVerified: false,
        hasSignedContract: true,
      })
    ).toEqual({ allowed: false, missingRequirements: ['KYC_VERIFIED'] });

    expect(
      evaluateDealCloseGate({
        hasCommissionInvoice: true,
        kycVerified: true,
        hasSignedContract: true,
      })
    ).toEqual({ allowed: true, missingRequirements: [] });
  });

  it('blocks prohibited AI commission/discount/DLD fee commitments', () => {
    expect(checkAiCommitmentGuardrail('We can waive agency commission for you').safe).toBe(false);
    expect(
      checkAiCommitmentGuardrail('Standard 2% agency fee applies, viewing available at 4 PM.').safe
    ).toBe(true);
  });
});
