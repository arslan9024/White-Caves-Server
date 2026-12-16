import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockEmit = vi.fn();
vi.mock('../../socketServer.js', () => ({
  getSocketServer: () => ({
    emit: mockEmit,
  }),
}));

import { fleetProbationService } from './fleetProbation.service.js';

describe('FleetProbationService', () => {
  const testSim = '+971501234567';

  beforeEach(() => {
    mockEmit.mockClear();
  });

  it('transitions to UNDER_REVIEW on DISCONNECT_BAN_RISK, recovers to PROBATION_2X_STRICT, and promotes to STANDARD after 15 clean sends with masked Socket.io events', () => {
    const underReview = fleetProbationService.recordEvent(testSim, { type: 'DISCONNECT_OR_ERROR' });
    expect(underReview.pacingMode).toBe('UNDER_REVIEW');
    expect(underReview.dailyLimit).toBe(0);
    expect(underReview.consecutiveCleanSends).toBe(0);

    const probation = fleetProbationService.recordEvent(testSim, { type: 'RECONNECT_VERIFIED' });
    expect(probation.pacingMode).toBe('PROBATION_2X_STRICT');
    expect(probation.dailyLimit).toBe(20);
    expect(mockEmit).toHaveBeenCalledWith(
      'whatsapp:probation:transition',
      expect.objectContaining({
        simId: '***4567',
        fromMode: 'UNDER_REVIEW',
        toMode: 'PROBATION_2X_STRICT',
        dailyLimit: 20,
      }),
    );

    mockEmit.mockClear();
    let state = probation;
    for (let i = 0; i < 15; i += 1) {
      state = fleetProbationService.recordEvent(testSim, { type: 'ACK_CONFIRMED', ack: 1 });
    }

    expect(state.pacingMode).toBe('STANDARD');
    expect(state.dailyLimit).toBe(40);
    expect(mockEmit).toHaveBeenCalledWith(
      'whatsapp:probation:transition',
      expect.objectContaining({
        simId: '***4567',
        fromMode: 'PROBATION_2X_STRICT',
        toMode: 'STANDARD',
        dailyLimit: 40,
        consecutiveCleanSends: 15,
      }),
    );
  });
});
