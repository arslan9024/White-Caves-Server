import { describe, it, expect } from 'vitest';
import { formatBilingualReply } from './bilingualTemplates.fp.js';

describe('bilingualTemplates.fp — EN/AR RTL-Safe Templates', () => {
  it('formats EN (ltr) and AR (rtl with RLM) templates', () => {
    const en = formatBilingualReply('EN', 'Ahmed', 'Pacifica');
    expect(en.dir).toBe('ltr');
    expect(en.text).toContain('Pacifica');

    const ar = formatBilingualReply('AR', 'أحمد', 'باسيفيكا');
    expect(ar.dir).toBe('rtl');
    expect(ar.text.startsWith('\u200F')).toBe(true);
  });
});
