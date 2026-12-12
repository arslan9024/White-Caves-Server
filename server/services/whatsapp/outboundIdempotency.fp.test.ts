import { describe, it, expect } from 'vitest';
import { buildOutboundIdempotencyKey, hashTemplateBody } from './outboundIdempotency.fp.js';

describe('outboundIdempotency.fp', () => {
  it('produces deterministic idempotency keys for identical inputs on the same day', () => {
    const now = new Date('2026-12-12T10:00:00Z');
    const a = buildOutboundIdempotencyKey({
      leadId: 'lead-1',
      campaignId: 'dh2-vardon',
      templateBody: 'Hello from White Caves',
      now,
    });
    const b = buildOutboundIdempotencyKey({
      leadId: 'lead-1',
      campaignId: 'dh2-vardon',
      templateBody: '  Hello from White Caves  ',
      now,
    });
    expect(a).toBe(b);
    expect(a).toBe(`lead-1:dh2-vardon:${hashTemplateBody('Hello from White Caves')}:2026-12-12`);
  });

  it('changes key across different date buckets or campaigns', () => {
    const day1 = buildOutboundIdempotencyKey({
      leadId: 'lead-1',
      campaignId: 'dh2-vardon',
      templateBody: 'Hello',
      now: new Date('2026-12-12T10:00:00Z'),
    });
    const day2 = buildOutboundIdempotencyKey({
      leadId: 'lead-1',
      campaignId: 'dh2-vardon',
      templateBody: 'Hello',
      now: new Date('2026-12-13T10:00:00Z'),
    });
    expect(day1).not.toBe(day2);
  });
});
