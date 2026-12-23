import { describe, expect, it } from 'vitest';
import { evaluateSimStability } from './sessionStabilityGuard.fp';

describe('sessionStabilityGuard.fp', () => {
  it('fails fast to PAIRING_REQUIRED on 401 or logged_out', () => {
    const res = evaluateSimStability({ sessionId: 'session-971503869886', lastErrorCode: 401 });
    expect(res.ok).toBe(false);
    expect(res.status).toBe('PAIRING_REQUIRED');
    expect(res.canSendOutbound).toBe(false);
  });

  it('enforces 55s per-SIM warm-up pacing', () => {
    const now = 1_700_000_000_000;
    const res = evaluateSimStability({
      sessionId: 'session-1',
      lastOutboundAtMs: now - 20_000,
      nowMs: now,
    });
    expect(res.status).toBe('RATE_PACING_WAIT');
    expect(res.canSendOutbound).toBe(false);
    expect(res.waitMs).toBe(35_000);
  });

  it('warns when lastSeenAt exceeds 12 days', () => {
    const now = 1_700_000_000_000;
    const thirteenDaysMs = 13 * 24 * 60 * 60 * 1000;
    const res = evaluateSimStability({
      sessionId: 'session-1',
      lastSeenAtMs: now - thirteenDaysMs,
      nowMs: now,
    });
    expect(res.status).toBe('EXPIRY_WARNING');
    expect(res.canSendOutbound).toBe(true);
  });
});
