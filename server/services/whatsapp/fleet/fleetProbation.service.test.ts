import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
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
  const testDigits = '971501234567';

  beforeEach(() => {
    mockEmit.mockClear();
    fleetProbationService.resetForTests(true);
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
        phoneDigits: testDigits,
        maskedPhone: '***4567',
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
        phoneDigits: testDigits,
        maskedPhone: '***4567',
        fromMode: 'PROBATION_2X_STRICT',
        toMode: 'STANDARD',
        dailyLimit: 40,
        consecutiveCleanSends: 15,
      }),
    );
  });

  it('persists consecutiveCleanSends, sentToday, pacingMode, and nextEligibleAtMs across restarts', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wa-probation-'));
    const ledgerPath = path.join(tmpDir, 'probation-ledger.json');
    try {
      fleetProbationService.setLedgerPath(ledgerPath);
      fleetProbationService.recordEvent(testSim, { type: 'DISCONNECT_OR_ERROR' });
      fleetProbationService.recordEvent(testSim, { type: 'RECONNECT_VERIFIED' });
      const afterAck = fleetProbationService.recordEvent(testSim, {
        type: 'ACK_CONFIRMED',
        ack: 1,
        nowMs: 1_700_000_000_000,
      });

      expect(afterAck.pacingMode).toBe('PROBATION_2X_STRICT');
      expect(afterAck.sentToday).toBe(1);
      expect(afterAck.consecutiveCleanSends).toBe(1);

      fleetProbationService.setLedgerPath(ledgerPath);
      const reloaded = fleetProbationService.getSimState(testSim);
      expect(reloaded.pacingMode).toBe('PROBATION_2X_STRICT');
      expect(reloaded.sentToday).toBe(1);
      expect(reloaded.consecutiveCleanSends).toBe(1);
      expect(reloaded.nextEligibleAtMs).toBe(afterAck.nextEligibleAtMs);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
