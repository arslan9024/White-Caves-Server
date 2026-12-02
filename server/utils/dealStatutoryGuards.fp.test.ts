import { describe, it, expect } from 'vitest';
import { validateIdempotencyKey, assertDealMutable } from './dealStatutoryGuards.fp.js';

describe('dealStatutoryGuards.fp — Idempotency & Completed Deal Lock', () => {
  it('enforces DLD/Ejari idempotency keys', () => {
    expect(validateIdempotencyKey('dld-2026-0001').valid).toBe(true);
    expect(validateIdempotencyKey('short').valid).toBe(false);
    expect(validateIdempotencyKey(undefined).valid).toBe(false);
  });

  it('rejects mutations on COMPLETED deals with 409', () => {
    expect(assertDealMutable('COMPLETED')).toEqual({
      allowed: false,
      httpStatus: 409,
      reason: 'IMMUTABLE_COMPLETED_DEAL: Completed deals cannot be modified or deleted',
    });
    expect(assertDealMutable('PENDING').allowed).toBe(true);
  });
});
