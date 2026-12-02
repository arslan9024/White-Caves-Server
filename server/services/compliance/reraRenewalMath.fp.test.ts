import { describe, it, expect } from 'vitest';
import { calculateNoticeDeadline } from './reraRenewalMath.fp';

describe('reraRenewalMath.fp (RERA Decree 43)', () => {
  it('enforces strict 90-day renewal notice deadline', () => {
    const onTime = calculateNoticeDeadline('2026-12-31', '2026-09-01');
    expect(onTime.isWithinNoticeWindow).toBe(true);
    expect(onTime.isLate).toBe(false);
    expect(onTime.daysUntilDeadline).toBeGreaterThanOrEqual(0);

    const late = calculateNoticeDeadline('2026-12-31', '2026-11-15');
    expect(late.isWithinNoticeWindow).toBe(false);
    expect(late.isLate).toBe(true);
    expect(late.daysUntilDeadline).toBeLessThan(0);
  });
});
