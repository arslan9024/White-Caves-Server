import { describe, expect, it } from 'vitest';
import { isProcessableLeadMessage } from '../services/whatsapp/whatsappJidGuard.fp.js';

describe('isProcessableLeadMessage', () => {
  it('returns false for status@broadcast', () => {
    expect(isProcessableLeadMessage({ from: 'status@broadcast' })).toBe(false);
  });

  it('returns false when isStatus is true even with a direct JID', () => {
    expect(
      isProcessableLeadMessage({ from: '971501234567@c.us', isStatus: true })
    ).toBe(false);
  });

  it('returns false when fromMe is true', () => {
    expect(
      isProcessableLeadMessage({ from: '971501234567@c.us', fromMe: true })
    ).toBe(false);
  });

  it('returns false for @newsletter JIDs', () => {
    expect(
      isProcessableLeadMessage({ from: '120363012345678901@newsletter' })
    ).toBe(false);
  });

  it('returns false for @g.us group JIDs', () => {
    expect(
      isProcessableLeadMessage({ from: '971501234567-1600000000@g.us' })
    ).toBe(false);
  });

  it('returns false for other @broadcast JIDs', () => {
    expect(
      isProcessableLeadMessage({ from: '1234567890@broadcast' })
    ).toBe(false);
  });

  it('returns false for empty, missing, or non-numeric-prefix JIDs', () => {
    expect(isProcessableLeadMessage({ from: '' })).toBe(false);
    expect(isProcessableLeadMessage({ from: null })).toBe(false);
    expect(isProcessableLeadMessage({ from: 'abc@c.us' })).toBe(false);
    expect(isProcessableLeadMessage({ from: '@c.us' })).toBe(false);
  });

  it('returns true for valid direct @c.us and @s.whatsapp.net lead JIDs', () => {
    expect(
      isProcessableLeadMessage({ from: '971501234567@c.us' })
    ).toBe(true);
    expect(
      isProcessableLeadMessage({
        from: '971501234567@s.whatsapp.net',
        isStatus: false,
        fromMe: false,
      })
    ).toBe(true);
  });
});
