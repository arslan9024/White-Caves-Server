// server/services/whatsapp/dubaiQuietHours.fp.test.ts
import { describe, expect, it } from 'vitest';
import { checkDubaiQuietHours } from './dubaiQuietHours.fp.js';

describe('checkDubaiQuietHours', () => {
  it('blocks 22:00 Asia/Dubai (18:00 UTC) as NIGHT_QUIET_HOURS', () => {
    const res = checkDubaiQuietHours(new Date('2026-12-12T18:00:00Z'));
    expect(res.blocked).toBe(true);
    expect(res.reason).toBe('NIGHT_QUIET_HOURS');
  });

  it('blocks 08:29 Asia/Dubai (04:29 UTC) and allows 08:30 Asia/Dubai (04:30 UTC)', () => {
    expect(checkDubaiQuietHours(new Date('2026-12-12T04:29:00Z')).blocked).toBe(true);
    expect(checkDubaiQuietHours(new Date('2026-12-12T04:30:00Z')).blocked).toBe(false);
  });

  it('blocks Friday 12:30 Asia/Dubai (08:30 UTC) as FRIDAY_PRAYER_WINDOW', () => {
    // 2026-12-11 is a Friday
    const res = checkDubaiQuietHours(new Date('2026-12-11T08:30:00Z'));
    expect(res.blocked).toBe(true);
    expect(res.reason).toBe('FRIDAY_PRAYER_WINDOW');
  });

  it('allows Friday 14:30 Asia/Dubai (10:30 UTC)', () => {
    const res = checkDubaiQuietHours(new Date('2026-12-11T10:30:00Z'));
    expect(res.blocked).toBe(false);
  });
});
