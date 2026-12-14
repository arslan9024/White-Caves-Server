import { describe, expect, it } from 'vitest';
import {
  maskJidForLog,
  parseNinaTarget,
  stripJidDomain,
  toCUsJid,
  toWhatsappNetJid,
} from '../services/nina/ninaJidCodec.fp.js';
import { NinaIdentityResolverService } from '../services/nina/ninaIdentityResolver.service.js';

describe('ninaJidCodec.fp', () => {
  it('normalizes local UAE, +971, and double-prefixed 97197150 numbers', () => {
    expect(parseNinaTarget('0503869886')).toMatchObject({
      kind: 'UAE_PHONE',
      e164: '+971503869886',
      cUsJid: '971503869886@c.us',
      rawDigits: '971503869886',
    });

    expect(parseNinaTarget('+971 50 386 9886')).toMatchObject({
      kind: 'UAE_PHONE',
      e164: '+971503869886',
    });

    expect(parseNinaTarget('971971503869886')).toMatchObject({
      kind: 'UAE_PHONE',
      e164: '+971503869886',
      rawDigits: '971503869886',
    });
  });

  it('normalizes international E.164 numbers (+44, +91)', () => {
    expect(parseNinaTarget('+44 7911 123456')).toMatchObject({
      kind: 'INTL_PHONE',
      e164: '+447911123456',
      cUsJid: '447911123456@c.us',
    });

    expect(parseNinaTarget('00919876543210')).toMatchObject({
      kind: 'INTL_PHONE',
      e164: '+919876543210',
    });
  });

  it('handles @c.us, @s.whatsapp.net, and @lid passthrough', () => {
    expect(parseNinaTarget('971503869886@c.us')).toMatchObject({
      kind: 'CUS_JID',
      e164: '+971503869886',
    });

    expect(parseNinaTarget('971503869886@s.whatsapp.net')).toMatchObject({
      kind: 'UAE_PHONE',
      e164: '+971503869886',
    });

    expect(parseNinaTarget('96950951092254@lid')).toMatchObject({
      kind: 'LID_JID',
      lidJid: '96950951092254@lid',
      rawDigits: '96950951092254',
    });
  });

  it('provides bidirectional formatting and AEG-043-P log masking', () => {
    expect(toCUsJid('+971503869886')).toBe('971503869886@c.us');
    expect(toWhatsappNetJid('+971503869886')).toBe('971503869886@s.whatsapp.net');
    expect(stripJidDomain('971503869886@c.us')).toBe('971503869886');
    expect(maskJidForLog('+971503869886')).toBe('+97150***9886');
    expect(maskJidForLog('96950951092254@lid')).toBe('969***254@lid');
  });
});

describe('NinaIdentityResolverService', () => {
  it('resolves bidirectional @lid <-> phoneE164 mappings', async () => {
    const resolver = new NinaIdentityResolverService();

    const record = await resolver.recordInboundIdentity(
      { from: '96950951092254@lid' },
      {
        getContactById: async () => ({ number: '971503869886' }),
      }
    );

    expect(record?.phoneE164).toBe('+971503869886');
    expect(record?.lidJid).toBe('96950951092254@lid');
    expect(resolver.resolveDisplayPhone('96950951092254@lid')).toBe('+971503869886');

    const outbound = await resolver.resolveOutboundTarget('+971503869886');
    expect(outbound?.jid).toBe('96950951092254@lid');
    expect(outbound?.phoneE164).toBe('+971503869886');
  });
});
