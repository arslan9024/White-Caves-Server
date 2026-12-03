import { describe, expect, it } from 'vitest';
import { evaluateWhatsAppDispatchPolicy, META_WINDOW_MS } from '../wabaWindowPolicy.fp';

describe('wabaWindowPolicy.fp', () => {
  it('never applies Meta 24h template locks to Linda (LINDA_WEB)', () => {
    const res = evaluateWhatsAppDispatchPolicy({
      channel: 'LINDA_WEB',
      lastInboundAtMs: null,
      nowMs: 10_000_000,
    });
    expect(res.mode).toBe('FREEFORM');
    expect(res.templateName).toBeNull();
    expect(res.windowExpired).toBe(false);
  });

  it('enforces Meta 24h window + template fallback for Zoe WABA (ZOE_WABA)', () => {
    const now = 100_000_000;
    const within24h = evaluateWhatsAppDispatchPolicy({
      channel: 'ZOE_WABA',
      lastInboundAtMs: now - 1000,
      nowMs: now,
    });
    expect(within24h.mode).toBe('FREEFORM');
    expect(within24h.windowExpired).toBe(false);

    const expired = evaluateWhatsAppDispatchPolicy({
      channel: 'ZOE_WABA',
      lastInboundAtMs: now - META_WINDOW_MS - 1,
      nowMs: now,
      fallbackTemplate: 'rera_renewal_alert',
    });
    expect(expired.mode).toBe('TEMPLATE_FALLBACK');
    expect(expired.templateName).toBe('rera_renewal_alert');
    expect(expired.windowExpired).toBe(true);
  });
});
