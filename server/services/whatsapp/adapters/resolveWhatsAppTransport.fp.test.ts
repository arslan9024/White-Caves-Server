import { describe, expect, it } from 'vitest';
import {
  DEFAULT_WHATSAPP_TRANSPORT,
  resolveWhatsAppTransport,
} from './resolveWhatsAppTransport.fp.js';

describe('resolveWhatsAppTransport', () => {
  it('defaults to WWEBJS when unset or blank', () => {
    expect(resolveWhatsAppTransport(undefined)).toEqual({
      ok: true,
      transport: DEFAULT_WHATSAPP_TRANSPORT,
      source: 'default',
    });
    expect(resolveWhatsAppTransport('   ')).toEqual({
      ok: true,
      transport: DEFAULT_WHATSAPP_TRANSPORT,
      source: 'default',
      rawValue: '   ',
    });
  });

  it('accepts valid transports case-insensitively', () => {
    expect(resolveWhatsAppTransport('baileys')).toEqual({
      ok: true,
      transport: 'BAILEYS',
      source: 'env',
      rawValue: 'BAILEYS',
    });
    expect(resolveWhatsAppTransport('meta_cloud')).toEqual({
      ok: true,
      transport: 'META_CLOUD',
      source: 'env',
      rawValue: 'META_CLOUD',
    });
  });

  it('falls back safely to WWEBJS on unknown values with ok: false', () => {
    expect(resolveWhatsAppTransport('invalid')).toEqual({
      ok: false,
      transport: 'WWEBJS',
      source: 'default',
      rawValue: 'invalid',
    });
  });
});
