import { describe, expect, it } from 'vitest';
import { evaluateDealCloseGate } from './dealStageGate.fp';

describe('dealStageGate.fp', () => {
  it('allows closing when all statutory requirements are met', () => {
    const result = evaluateDealCloseGate({
      hasCommissionInvoice: true,
      kycVerified: true,
      hasSignedContract: true,
    });
    expect(result.allowed).toBe(true);
    expect(result.missingRequirements).toEqual([]);
  });

  it('blocks closing and lists missing requirements', () => {
    const result = evaluateDealCloseGate({
      hasCommissionInvoice: false,
      kycVerified: true,
      hasSignedContract: false,
    });
    expect(result.allowed).toBe(false);
    expect(result.missingRequirements).toEqual(['COMMISSION_INVOICE', 'SIGNED_CONTRACT']);
  });
});
