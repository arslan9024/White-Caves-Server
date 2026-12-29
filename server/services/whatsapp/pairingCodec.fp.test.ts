// server/services/whatsapp/pairingCodec.fp.test.ts
import { describe, it, expect } from 'vitest';
import {
  normalizeE164Digits,
  maskPhoneNumber,
  validatePairingPayload,
  mapPairingError,
  PairingRateLimitError,
} from './pairingCodec.fp.js';

describe('pairingCodec.fp', () => {
  it('strips non-digits from E.164 phone numbers', () => {
    expect(normalizeE164Digits('+971503869886')).toBe('971503869886');
    expect(normalizeE164Digits('+971 50 386 9886')).toBe('971503869886');
  });

  it('masks phone numbers for logs (AEG-043-P)', () => {
    expect(maskPhoneNumber('+971503869886')).toBe('+971***9886');
    expect(maskPhoneNumber('123')).toBe('***');
  });

  it('validates pairing payload for canonical phoneDigits', () => {
    const res = validatePairingPayload({
      phoneDigits: '971503869886',
      phone: '+971503869886',
      method: 'code',
      forceFreshPair: true,
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.value.phoneDigits).toBe('971503869886');
      expect(res.value.digits).toBe('971503869886');
      expect(res.value.forceFreshPair).toBe(true);
    }
  });

  it('maps rate-limit and auth errors deterministically', () => {
    const rateLimited = mapPairingError(new PairingRateLimitError('Too many attempts', 90));
    expect(rateLimited.status).toBe(429);
    expect(rateLimited.code).toBe('PAIRING_RATE_LIMITED');
    expect(rateLimited.retryAfterSeconds).toBe(90);

    const authErr = mapPairingError(new Error('401 Unauthorized'));
    expect(authErr.status).toBe(401);
    expect(authErr.code).toBe('PAIRING_AUTH_ERROR');
  });
});
