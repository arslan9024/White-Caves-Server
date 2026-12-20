import { describe, expect, it } from 'vitest';
import { isPublicAuthRoute, timingSafeKeyMatch } from './serviceKeyCodec.fp.js';

describe('serviceKeyCodec.fp', () => {
  it('matches identical non-empty keys in constant time and fails closed otherwise', () => {
    expect(timingSafeKeyMatch('secret-key-123', 'secret-key-123')).toBe(true);
    expect(timingSafeKeyMatch('secret-key-123', 'secret-key-124')).toBe(false);
    expect(timingSafeKeyMatch('short', 'much-longer')).toBe(false);
    expect(timingSafeKeyMatch(undefined, 'secret')).toBe(false);
    expect(timingSafeKeyMatch('secret', undefined)).toBe(false);
    expect(timingSafeKeyMatch('', '')).toBe(false);
  });

  it('allows OPTIONS preflight and whitelisted public routes', () => {
    expect(isPublicAuthRoute('OPTIONS', '/api/whatsapp/fleet/snapshot')).toBe(true);
    expect(isPublicAuthRoute('GET', '/api/aegis/health')).toBe(true);
    expect(isPublicAuthRoute('POST', '/api/auth/login')).toBe(true);
    expect(isPublicAuthRoute('GET', '/api/public/properties')).toBe(true);
    expect(isPublicAuthRoute('GET', '/api/whatsapp/fleet/snapshot')).toBe(false);
  });
});
