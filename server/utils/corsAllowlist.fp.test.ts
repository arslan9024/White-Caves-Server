import { describe, it, expect } from 'vitest';
import { isOriginAllowed } from './corsAllowlist.fp.js';

describe('corsAllowlist.fp — Production CORS Allowlist', () => {
  it('allows only explicit production origins and rejects unknown/empty origins', () => {
    expect(isOriginAllowed('https://crm.whitecaves.ae')).toBe(true);
    expect(isOriginAllowed('https://evil.example.com')).toBe(false);
    expect(isOriginAllowed(undefined)).toBe(false);
  });
});
