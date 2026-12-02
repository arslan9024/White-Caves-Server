import { describe, it, expect } from 'vitest';
import { isHotLeadSlaBreached } from './hotLeadSla.fp.js';

describe('hotLeadSla.fp — 15-Minute HOT Lead Follow-Up SLA', () => {
  const now = new Date('2026-12-02T10:20:00Z');

  it('flags HOT_NOW leads with no agent action after 15 minutes', () => {
    expect(isHotLeadSlaBreached('HOT_NOW', '2026-12-02T10:00:00Z', null, now)).toBe(true);
    expect(isHotLeadSlaBreached('HOT_NOW', '2026-12-02T10:00:00Z', '2026-12-02T10:05:00Z', now)).toBe(false);
    expect(isHotLeadSlaBreached('WARM_7D', '2026-12-02T10:00:00Z', null, now)).toBe(false);
  });
});
