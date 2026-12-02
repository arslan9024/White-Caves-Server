import { describe, it, expect } from 'vitest';
import { isHumanTakeoverActive } from './humanTakeoverGate.fp.js';

describe('humanTakeoverGate.fp — Gate 3 (30-Min Human Takeover)', () => {
  it('blocks AI auto-reply within 30 minutes of a live fromMe message', () => {
    const now = 1_700_000_000_000;
    expect(isHumanTakeoverActive(now - 10 * 60_000, now).blocked).toBe(true);
    expect(isHumanTakeoverActive(now - 31 * 60_000, now).blocked).toBe(false);
    expect(isHumanTakeoverActive(null, now).blocked).toBe(false);
  });
});
