import { describe, expect, it } from 'vitest';
import {
  classifyPhoneTarget,
  maskPhoneForLog,
  salvagePhoneDigits,
  toE164,
  toInternationalDisplay,
  toLocalDisplay,
  toWhatsAppJid,
} from '../phone/index.js';

describe('shared/phone canonical normalizer & validator', () => {
  it('normalizes UAE local, bare, 00971, and trunk-zero formats to E.164', () => {
    expect(toE164('050 123 4567')).toBe('+971501234567');
    expect(toE164('501234567')).toBe('+971501234567');
    expect(toE164('00971501234567')).toBe('+971501234567');
    expect(toE164('9710501234567')).toBe('+971501234567');
    expect(toE164('971971501234567')).toBe('+971501234567');
  });

  it('salvages double-prefixed international numbers (+971966..., +97144..., +97191...)', () => {
    expect(salvagePhoneDigits('+971966501234567')).toMatchObject({
      e164: '+966501234567',
      salvaged: true,
      salvageReason: 'double_prefixed_intl',
    });
    expect(toE164('971447911123456')).toBe('+447911123456');
    expect(toE164('971919876543210')).toBe('+919876543210');
    expect(toE164('971923211234567')).toBe('+923211234567');
  });

  it('salvages 24-digit concatenated dual UAE numbers (root cause of 971***381)', () => {
    const res = salvagePhoneDigits('+971501234567971509876381');
    expect(res).toMatchObject({
      e164: '+971501234567',
      salvaged: true,
      salvageReason: 'concatenated_dual_number',
    });
    const validated = classifyPhoneTarget('+971501234567971509876381');
    expect(validated.classification).toBe('UAE_MOBILE');
    expect(validated.isWhatsappCallable).toBe(true);
    expect(validated.cUsJid).toBe('971501234567@c.us');
  });

  it('classifies UAE_LANDLINE, INTL_MOBILE, WHATSAPP_LID, GROUP_JID, and INVALID', () => {
    expect(classifyPhoneTarget('+971480094483')).toMatchObject({
      classification: 'UAE_LANDLINE',
      isWhatsappCallable: false,
      rejectionReason: 'uae_landline_not_mobile',
    });
    expect(classifyPhoneTarget('+44 7911 123456')).toMatchObject({
      classification: 'INTL_MOBILE',
      isWhatsappCallable: true,
      e164: '+447911123456',
      countryCode: '44',
    });
    expect(classifyPhoneTarget('96950951092254@lid')).toMatchObject({
      classification: 'WHATSAPP_LID',
      isWhatsappCallable: false,
      lidJid: '96950951092254@lid',
    });
    expect(classifyPhoneTarget('120363012345@g.us')).toMatchObject({
      classification: 'GROUP_JID',
      isWhatsappCallable: false,
    });
    expect(classifyPhoneTarget('12345')).toMatchObject({
      classification: 'INVALID',
      isWhatsappCallable: false,
    });
  });

  it('formats local/international display, WhatsApp JIDs, and AEG-043-P log masks', () => {
    expect(toLocalDisplay('+971501234567')).toBe('050 123 4567');
    expect(toInternationalDisplay('0501234567')).toBe('+971 50 123 4567');
    expect(toWhatsAppJid('050 123 4567')).toBe('971501234567@c.us');
    expect(toWhatsAppJid('96950951092254@lid')).toBe('96950951092254@lid');
    expect(maskPhoneForLog('+971501234381')).toBe('971***381');
    expect(maskPhoneForLog('96950951092254@lid')).toBe('969***254@lid');
  });
});
