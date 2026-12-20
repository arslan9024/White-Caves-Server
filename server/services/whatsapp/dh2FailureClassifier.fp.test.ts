import { describe, expect, it } from 'vitest';
import {
  classifyDh2Failure,
  computeRetryBackoffMs,
  isRetryableDh2Entry,
  partitionDh2Failures,
} from './dh2FailureClassifier.fp.js';

describe('dh2FailureClassifier.fp', () => {
  it('classifies permanent failures (no_whatsapp, dnc_suppressed, invalid JID) as non-retryable', () => {
    expect(classifyDh2Failure({ status: 'no_whatsapp' }).retryable).toBe(false);
    expect(classifyDh2Failure({ status: 'dnc_suppressed' }).retryable).toBe(false);
    expect(
      classifyDh2Failure({ status: 'failed', reason: 'invalid_uae_mobile_format' }).retryable
    ).toBe(false);
    expect(isRetryableDh2Entry({ status: 'sent' })).toBe(false);
  });

  it('classifies transient session/transport/rate-limit/null errors as retryable', () => {
    expect(classifyDh2Failure({ status: 'failed', error: null }).retryable).toBe(true);
    expect(classifyDh2Failure({ status: 'failed', error: '429 rate limit exceeded' })).toMatchObject({
      disposition: 'TRANSIENT',
      retryable: true,
      category: 'rate_limit',
    });
    expect(classifyDh2Failure({ status: 'failed', error: 'Session closed / connectex' })).toMatchObject({
      disposition: 'TRANSIENT',
      retryable: true,
      category: 'session_or_transport',
    });
  });

  it('computes capped exponential backoff delays', () => {
    expect(computeRetryBackoffMs(0, 1000, 10000)).toBe(1000);
    expect(computeRetryBackoffMs(1, 1000, 10000)).toBe(2000);
    expect(computeRetryBackoffMs(5, 1000, 10000)).toBe(10000);
  });

  it('partitions failed ledger entries cleanly into retryable vs permanent', () => {
    const { retryable, permanent } = partitionDh2Failures([
      { status: 'sent' },
      { status: 'failed', error: null },
      { status: 'no_whatsapp', error: 'No WhatsApp account' },
      { status: 'failed', error: 'invalid_uae_mobile_format' },
      { status: 'failed', error: 'ETIMEDOUT' },
    ]);
    expect(retryable).toHaveLength(2);
    expect(permanent).toHaveLength(2);
  });
});
