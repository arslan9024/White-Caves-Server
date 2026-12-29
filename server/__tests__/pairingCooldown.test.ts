import { describe, expect, it, beforeEach } from 'vitest';
import {
  clearPairingCooldown,
  evaluatePairingGate,
  recordPairingCooldown429,
} from '../services/whatsapp/pairingCooldown.fp.js';

describe('pairingCooldown.fp', () => {
  const phoneDigits = '971505760056';

  beforeEach(() => {
    clearPairingCooldown(phoneDigits);
  });

  it('allows pairing when no cooldown is active', () => {
    const gate = evaluatePairingGate(phoneDigits, 1_000_000);
    expect(gate.allowed).toBe(true);
    expect(gate.remainingSeconds).toBe(0);
  });

  it('enforces retryAfterSeconds + 15s safety buffer on HTTP 429', () => {
    const now = 1_000_000;
    const gate = recordPairingCooldown429(phoneDigits, 19, now);
    expect(gate.allowed).toBe(false);
    expect(gate.remainingSeconds).toBe(34);

    const mid = evaluatePairingGate(phoneDigits, now + 10_000);
    expect(mid.allowed).toBe(false);
    expect(mid.remainingSeconds).toBe(24);

    const expired = evaluatePairingGate(phoneDigits, now + 34_000);
    expect(expired.allowed).toBe(true);
    expect(expired.remainingSeconds).toBe(0);
  });
});
