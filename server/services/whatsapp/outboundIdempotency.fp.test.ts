// server/services/whatsapp/outboundIdempotency.fp.test.ts
import { describe, expect, it } from 'vitest';
import { buildOutboundIdempotencyKey } from './outboundIdempotency.fp.js';

describe('buildOutboundIdempotencyKey', () => {
  it('produces identical keys for identical inputs and trims whitespace', () => {
    const k1 = buildOutboundIdempotencyKey('dh2-p1', '+971501234567', 'Hello');
    const k2 = buildOutboundIdempotencyKey(' dh2-p1 ', ' +971501234567 ', ' Hello ');
    expect(k1).toBe(k2);
    expect(k1).toHaveLength(64);
  });

  it('produces distinct keys when campaign, phone, or template changes', () => {
    const base = buildOutboundIdempotencyKey('dh2-p1', '+971501234567', 'Hello');
    expect(buildOutboundIdempotencyKey('dh2-p2', '+971501234567', 'Hello')).not.toBe(base);
    expect(buildOutboundIdempotencyKey('dh2-p1', '+971509999999', 'Hello')).not.toBe(base);
    expect(buildOutboundIdempotencyKey('dh2-p1', '+971501234567', 'Hi there')).not.toBe(base);
  });
});
