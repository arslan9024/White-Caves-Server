import { describe, it, expect } from 'vitest';
import { resolveRequestId } from './requestCorrelation.fp.js';

describe('requestCorrelation.fp — Structured Request-ID Correlation', () => {
  it('preserves incoming x-request-id or generates a req_ prefixed ID', () => {
    expect(resolveRequestId('abc-123')).toBe('abc-123');
    expect(resolveRequestId(undefined)).toMatch(/^req_[a-f0-9-]{12}$/);
  });
});
