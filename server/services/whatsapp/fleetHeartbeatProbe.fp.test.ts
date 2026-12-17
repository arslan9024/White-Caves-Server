import { describe, expect, it } from 'vitest';
import {
  evaluateHeartbeatMetrics,
  runActiveHeartbeatProbe,
} from './fleetHeartbeatProbe.fp.js';

describe('fleetHeartbeatProbe.fp', () => {
  it('passes when state is CONNECTED, Store is connected, drift & RSS are within bounds', async () => {
    const res = await runActiveHeartbeatProbe(
      {
        getState: async () => 'CONNECTED',
        evaluateStoreConnected: async () => true,
      },
      { rssMbOverride: 400 },
    );
    expect(res.healthy).toBe(true);
  });

  it('fails when RSS exceeds 950 MB threshold', () => {
    const res = evaluateHeartbeatMetrics({
      state: 'CONNECTED',
      storeConnected: true,
      eventLoopDriftMs: 10,
      rssMb: 980,
    });
    expect(res.healthy).toBe(false);
    expect(res.reason).toBe('RSS_THRESHOLD_EXCEEDED');
  });

  it('fails with PROBE_TIMEOUT when target hangs past timeoutMs', async () => {
    const res = await runActiveHeartbeatProbe(
      {
        getState: () => new Promise(() => {}),
      },
      { timeoutMs: 30 },
    );
    expect(res.healthy).toBe(false);
    expect(res.reason).toBe('PROBE_TIMEOUT');
  });
});
