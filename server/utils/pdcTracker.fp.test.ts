import { describe, it, expect } from 'vitest';
import { evaluatePdcReminder } from './pdcTracker.fp.js';

describe('pdcTracker.fp — PDC Clearance & Bounce Alerts', () => {
  const now = new Date('2026-12-01T00:00:00Z');

  it('triggers BOUNCE_ALERT on bounced cheques and UPCOMING_REMINDER within 7 days', () => {
    expect(evaluatePdcReminder('CHQ-101', 'BOUNCED', '2026-12-01T00:00:00Z', now).action).toBe('BOUNCE_ALERT');
    expect(evaluatePdcReminder('CHQ-102', 'PENDING', '2026-12-05T00:00:00Z', now).action).toBe('UPCOMING_REMINDER');
    expect(evaluatePdcReminder('CHQ-103', 'CLEARED', '2026-12-05T00:00:00Z', now).action).toBe('NONE');
  });
});
