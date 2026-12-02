import { describe, it, expect } from 'vitest';
import {
  maskPhoneContact,
  sanitizePublicPayload,
  redactSensitiveLogFields,
} from './privacySanitizer.fp';

describe('privacySanitizer.fp (AEG-043-P)', () => {
  it('masks UAE phone numbers preserving only last 4 digits', () => {
    expect(maskPhoneContact('+971501234567')).toBe('*********4567');
    expect(maskPhoneContact('1234')).toBe('****');
    expect(maskPhoneContact(null)).toBeNull();
  });

  it('strips all AEG-043-P fields from nested public property payloads', () => {
    const payload = {
      id: 'prop-1',
      title: 'Damac Hills 2 Villa',
      doorNumber: 'V-402',
      plotNumber: 'PLT-9981',
      sdNumber: 'SD-112',
      municipalityNo: 'MUN-882',
      dewaPremiseNo: 'DEWA-774123',
      landlordPhone: '+971501234567',
      nested: [{ ownerPhone: '+971529876543', bedrooms: 4 }],
    };

    const sanitized = sanitizePublicPayload(payload);
    expect(sanitized.title).toBe('Damac Hills 2 Villa');
    expect(sanitized.doorNumber).toBe('[REDACTED-AEG-043-P]');
    expect(sanitized.plotNumber).toBe('[REDACTED-AEG-043-P]');
    expect(sanitized.sdNumber).toBe('[REDACTED-AEG-043-P]');
    expect(sanitized.municipalityNo).toBe('[REDACTED-AEG-043-P]');
    expect(sanitized.dewaPremiseNo).toBe('[REDACTED-AEG-043-P]');
    expect(sanitized.landlordPhone).toBe('*********4567');
    expect(sanitized.nested[0].ownerPhone).toBe('*********6543');
    expect(sanitized.nested[0].bedrooms).toBe(4);
  });

  it('redacts tokens, OTPs, and AEG-043-P fields from structured logs', () => {
    const log = {
      event: 'auth_login',
      token: 'jwt-secret-token',
      otp: '123456',
      dewaPremiseNo: 'DEWA-774123',
      status: 200,
    };
    const redacted = redactSensitiveLogFields(log);
    expect(redacted.token).toBe('[REDACTED]');
    expect(redacted.otp).toBe('[REDACTED]');
    expect(redacted.dewaPremiseNo).toBe('[REDACTED]');
    expect(redacted.status).toBe(200);
  });
});
