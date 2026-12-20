import { describe, expect, it } from 'vitest';
import {
  enrichFounderPayload,
  extractBearerToken,
  isDevFounderToken,
} from './bearerTokenParser.fp.js';

describe('bearerTokenParser.fp', () => {
  it('extracts valid Bearer token and trims whitespace', () => {
    expect(extractBearerToken('Bearer abc.def.ghi')).toBe('abc.def.ghi');
    expect(extractBearerToken('Bearer   my-token  ')).toBe('my-token');
  });

  it('returns null for missing, empty, or non-Bearer headers', () => {
    expect(extractBearerToken(undefined)).toBeNull();
    expect(extractBearerToken('')).toBeNull();
    expect(extractBearerToken('Basic dXNlcjpwYXNz')).toBeNull();
    expect(extractBearerToken('Bearer   ')).toBeNull();
  });

  it('identifies dev founder tokens', () => {
    expect(isDevFounderToken('dev-founder-123')).toBe(true);
    expect(isDevFounderToken('founder-offline-token')).toBe(true);
    expect(isDevFounderToken('eyJhbGciOiJIUzI1NiJ9')).toBe(false);
  });

  it('enriches founder email with Level 5 master payload', () => {
    const enriched = enrichFounderPayload({
      id: 'u1',
      email: 'ARSLANMALIKGORAHA@gmail.com',
      role: 'agent',
    });
    expect(enriched.role).toBe('managing_director');
    expect(enriched.accessLevel).toBe(5);
    expect(enriched.tier).toBe('LEVEL_5_MASTER');
  });
});
