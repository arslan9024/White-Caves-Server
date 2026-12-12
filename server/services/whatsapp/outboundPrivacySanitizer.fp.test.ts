import { describe, expect, it } from 'vitest';
import { sanitizeOutboundWhatsAppText } from './outboundPrivacySanitizer.fp.js';

describe('outboundPrivacySanitizer.fp (AEG-043-P)', () => {
  it('passes clean marketing/reply text untouched', () => {
    const res = sanitizeOutboundWhatsAppText('Hi, we have a 3BR villa available in DAMAC Hills 2.');
    expect(res.blocked).toBe(false);
    expect(res.redactedFields).toEqual([]);
    expect(res.safeText).toBe('Hi, we have a 3BR villa available in DAMAC Hills 2.');
  });

  it('redacts doorNumber, plotNumber, sdNumber, municipalityNo, dewaPremiseNo, and landlord phone', () => {
    const leaky =
      'Details: doorNumber: V-104, plotNumber: PLT-908, sdNumber: SD-771, municipalityNo: MUN-552, dewaPremiseNo: 99887766, landlord phone: +971 50 123 4567';
    const res = sanitizeOutboundWhatsAppText(leaky);
    expect(res.blocked).toBe(true);
    expect(res.redactedFields).toEqual([
      'doorNumber',
      'plotNumber',
      'sdNumber',
      'municipalityNo',
      'dewaPremiseNo',
      'landlordPhone',
    ]);
    expect(res.safeText).not.toContain('V-104');
    expect(res.safeText).not.toContain('PLT-908');
    expect(res.safeText).not.toContain('99887766');
    expect(res.safeText).not.toContain('+971 50 123 4567');
  });
});
