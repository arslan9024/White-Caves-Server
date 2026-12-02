import { describe, it, expect } from 'vitest';
import {
  maskSensitiveValue,
  sanitizePublicPayload,
  correlationIdMiddleware,
} from './privacySanitizer.fp.js';

describe('privacySanitizer.fp (AEG-043-P)', () => {
  it('masks sensitive property & landlord fields recursively', () => {
    const input = {
      id: 'prop-1',
      cluster: 'Vardon',
      doorNumber: 'V-104',
      plotNumber: 'PLT-9988',
      dewaPremiseNo: '1234567890',
      nested: {
        ownerPhone: '+971501234567',
        bedrooms: 3,
      },
    };
    const out = sanitizePublicPayload(input);
    expect(out.cluster).toBe('Vardon');
    expect(out.doorNumber).toBe('V-***04');
    expect(out.plotNumber).toBe('PL***88');
    expect(out.dewaPremiseNo).toBe('12***90');
    expect(out.nested.ownerPhone).toBe('+9***67');
    expect(out.nested.bedrooms).toBe(3);
  });

  it('handles nullish values in maskSensitiveValue', () => {
    expect(maskSensitiveValue(null)).toBe('[MASKED]');
    expect(maskSensitiveValue('A')).toBe('***');
  });

  it('propagates or generates x-request-id header', () => {
    const req: any = { headers: {} };
    const headers: Record<string, string> = {};
    const res: any = { setHeader: (k: string, v: string) => (headers[k] = v) };
    let called = false;
    correlationIdMiddleware(req, res, () => {
      called = true;
    });
    expect(called).toBe(true);
    expect(req.headers['x-request-id']).toBeTruthy();
    expect(headers['x-request-id']).toBe(req.headers['x-request-id']);
  });
});
