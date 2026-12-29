import { describe, expect, it } from 'vitest';
import { FLEET_MASTER_PHONE_DIGITS } from './fleet.constants.js';
import {
  evaluateHeartbeatEscalation,
  probeFleetHeartbeatsBounded,
  probeSimHeartbeat,
} from './sessionHeartbeat.fp.js';

describe('sessionHeartbeat.fp', () => {
  it('isolates a hung Chromium getState() call via strict timeout', async () => {
    const hung = () => new Promise<string | null>(() => {});
    const res = await probeSimHeartbeat('971505110636', hung, 40);
    expect(res.ok).toBe(false);
    expect(res.timedOut).toBe(true);
    expect(res.phoneDigits).toBe('***0636');
  });

  it('probes fleet heartbeats with bounded concurrency without stalling healthy SIMs', async () => {
    const results = await probeFleetHeartbeatsBounded(
      [
        { phoneDigits: '971505110636', getState: () => new Promise<string | null>(() => {}) },
        { phoneDigits: '971559156636', getState: async () => 'CONNECTED' },
        { phoneDigits: '971589969886', getState: async () => 'CONNECTED' },
        { phoneDigits: FLEET_MASTER_PHONE_DIGITS, getState: async () => 'OPENING' },
      ],
      3,
      40,
    );

    expect(results).toHaveLength(4);
    expect(results[0].timedOut).toBe(true);
    expect(results[1].ok).toBe(true);
    expect(results[2].ok).toBe(true);
    expect(results[3].ok).toBe(false);
    expect(results[3].timedOut).toBe(false);
  });

  it('requires 2 consecutive heartbeat timeouts before escalating', () => {
    const first = evaluateHeartbeatEscalation(0, true);
    expect(first.consecutiveTimeouts).toBe(1);
    expect(first.shouldEscalate).toBe(false);

    const second = evaluateHeartbeatEscalation(first.consecutiveTimeouts, true);
    expect(second.consecutiveTimeouts).toBe(2);
    expect(second.shouldEscalate).toBe(true);

    const reset = evaluateHeartbeatEscalation(second.consecutiveTimeouts, false);
    expect(reset.consecutiveTimeouts).toBe(0);
    expect(reset.shouldEscalate).toBe(false);
  });
});
