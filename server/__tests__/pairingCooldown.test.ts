import { describe, expect, it, beforeEach } from 'vitest';
import {
  clearPairingCooldown,
  evaluatePairingGate,
  recordPairingCooldown429,
} from '../services/whatsapp/pairingCooldown.fp.js';

describe('pairingCooldown.fp', () => {
  const simId = 'session-master';

  beforeEach(() => {
    clearPairingCooldown(simId);
  });

  it('allows pairing when no cooldown is active', () => {
    const gate = evaluatePairingGate(simId, 1_000_000);
    expect(gate.allowed).toBe(true);
    expect(gate.remainingSeconds).toBe(0);
  });

  it('enforces retryAfterSeconds + 15s safety buffer on HTTP 429', () => {
    const now = 1_000_000;
    const gate = recordPairingCooldown429(simId, 19, now);
    expect(gate.allowed).toBe(false);
    expect(gate.remainingSeconds).toBe(34);

    const mid = evaluatePairingGate(simId, now + 10_000);
    expect(mid.allowed).toBe(false);
    expect(mid.remainingSeconds).toBe(24);

    const expired = evaluatePairingGate(simId, now + 34_000);
    expect(expired.allowed).toBe(true);
    expect(expired.remainingSeconds).toBe(0);
  });
});
