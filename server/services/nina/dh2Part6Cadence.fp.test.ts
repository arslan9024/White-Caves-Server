import { describe, it, expect } from 'vitest';
import { isEligibleForPart6Nurture } from './dh2Part6Cadence.fp.js';

describe('dh2Part6Cadence.fp — 72h-7d Follow-Up Nurture Cadence', () => {
  const now = new Date('2026-12-05T12:00:00Z');

  it('allows nurture between 72h and 7d and blocks opt-outs', () => {
    expect(isEligibleForPart6Nurture('2026-12-01T12:00:00Z', false, now).eligible).toBe(true);
    expect(isEligibleForPart6Nurture('2026-12-04T12:00:00Z', false, now).reason).toBe('TOO_SOON_UNDER_72H');
    expect(isEligibleForPart6Nurture('2026-12-01T12:00:00Z', true, now).reason).toBe('OPTED_OUT');
  });
});
