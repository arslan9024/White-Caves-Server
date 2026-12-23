import { describe, it, expect } from 'vitest';
import { DuplicatePitchGuard } from './duplicatePitchGuard.service.js';

describe('duplicatePitchGuard.fp — Gate 5 (14-Day Duplicate Unit Pitch Guard)', () => {
  it('blocks duplicate unit pitches within 14 days and allows after 14 days', () => {
    const guard = new DuplicatePitchGuard();
    const t0 = 1_700_000_000_000;
    expect(guard.canPitch('+971501112233', 'Vardon-12', t0)).toBe(true);
    guard.recordPitch('+971501112233', 'Vardon-12', t0);
    expect(guard.canPitch('+971501112233', 'Vardon-12', t0 + 5 * 86_400_000)).toBe(false);
    expect(guard.canPitch('+971501112233', 'Vardon-12', t0 + 15 * 86_400_000)).toBe(true);
  });
});
