import { describe, it, expect } from 'vitest';
import { advanceAckState } from './ackTracker.fp.js';

describe('ackTracker.fp — WhatsApp ACK State Progression', () => {
  it('advances SENT -> DELIVERED -> READ monotonically without regressing', () => {
    expect(advanceAckState(undefined, 'SENT')).toBe('SENT');
    expect(advanceAckState('SENT', 'DELIVERED')).toBe('DELIVERED');
    expect(advanceAckState('DELIVERED', 'READ')).toBe('READ');
    expect(advanceAckState('READ', 'DELIVERED')).toBe('READ');
  });
});
