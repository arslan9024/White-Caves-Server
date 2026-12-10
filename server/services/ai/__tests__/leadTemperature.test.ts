import { describe, it, expect } from 'vitest';
import { classifyLeadTemperature } from '../leadTemperature.fp';
import { canonicalizePhone, inspectPhone, maskPhoneForLog } from '../phoneNormalizer.fp';

describe('phoneNormalizer.fp (Fuzz & Edge Cases)', () => {
  it('normalizes UAE local, 00971, and WhatsApp JID formats', () => {
    expect(canonicalizePhone('050 511 0636')).toBe('+971505110636');
    expect(canonicalizePhone('00971-50-511-0636')).toBe('+971505110636');
    expect(canonicalizePhone('971505110636@c.us')).toBe('+971505110636');
    expect(canonicalizePhone('971505110636@s.whatsapp.net')).toBe('+971505110636');
    expect(canonicalizePhone('971505110636@lid')).toBe('+971505110636');
  });

  it('quarantines landlines and malformed fuzz inputs', () => {
    expect(inspectPhone('+97143211234').isLandline).toBe(true);
    expect(inspectPhone('+97143211234').isValidMobile).toBe(false);
    expect(canonicalizePhone('')).toBe('');
    expect(canonicalizePhone('🔥🔥🔥')).toBe('');
    expect(canonicalizePhone(null)).toBe('');
  });

  it('masks phone numbers per AEG-043-P', () => {
    expect(maskPhoneForLog('+971505110636')).toBe('+97150***0636');
    expect(maskPhoneForLog('invalid')).toBe('[INVALID_PHONE]');
  });
});

describe('leadTemperature.fp (Monotonic Tier & Bilingual Lexicon)', () => {
  it('promotes ICE_COLD to COLD on human inbound reply, ignoring auto-replies', () => {
    const autoReplyOnly = classifyLeadTemperature(
      [{ fromMe: false, body: 'Thank you for contacting us, we are out of office.' }],
      'ICE_COLD',
    );
    expect(autoReplyOnly.nextTier).toBe('ICE_COLD');

    const humanReply = classifyLeadTemperature(
      [{ fromMe: false, body: 'Yes hello' }],
      'ICE_COLD',
    );
    expect(humanReply.nextTier).toBe('COLD');
  });

  it('promotes to WARM on cluster/rent/role intent (EN & AR)', () => {
    const enWarm = classifyLeadTemperature(
      [{ fromMe: false, body: 'I am the owner of a 3BR in Vardon, looking to rent' }],
      'COLD',
    );
    expect(enWarm.nextTier).toBe('WARM');
    expect(enWarm.detectedRole).toBe('LANDLORD');

    const arWarm = classifyLeadTemperature(
      [{ fromMe: false, body: 'كم السعر للإيجار؟' }],
      'ICE_COLD',
    );
    expect(arWarm.nextTier).toBe('WARM');
  });

  it('promotes to HOT on viewing/cheque/location intent and never downgrades', () => {
    const hot = classifyLeadTemperature(
      [{ fromMe: false, body: 'Can we book a viewing today? Send location please' }],
      'WARM',
    );
    expect(hot.nextTier).toBe('HOT');

    const monotonic = classifyLeadTemperature(
      [{ fromMe: false, body: 'ok' }],
      'HOT',
    );
    expect(monotonic.nextTier).toBe('HOT');
  });

  it('respects tierLockedByHuman override', () => {
    const locked = classifyLeadTemperature(
      [{ fromMe: false, body: 'Book a viewing tomorrow' }],
      'COLD',
      true,
    );
    expect(locked.nextTier).toBe('COLD');
  });
});
