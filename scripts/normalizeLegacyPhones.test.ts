import { describe, expect, it } from 'vitest';
import {
  classifyLegacyPhone,
  detectLeadCollisions,
} from './normalizeLegacyPhones.js';

describe('normalizeLegacyPhones', () => {
  it('salvages 24-digit concatenated UAE numbers (Category A)', () => {
    const res = classifyLegacyPhone('971501234567971559876543');
    expect(res.category).toBe('CAT_A_CONCAT');
    expect(res.e164).toBe('+971501234567');
    expect(res.digits).toBe('971501234567');
  });

  it('repairs double-prefixed international numbers like +971966... (Category B)', () => {
    const res = classifyLegacyPhone('+971966501234567');
    expect(res.category).toBe('CAT_B_DOUBLE_PREFIX');
    expect(res.e164).toBe('+966501234567');
    expect(res.digits).toBe('966501234567');
  });

  it('quarantines permanently invalid phone strings (Category C)', () => {
    const res = classifyLegacyPhone('9719999999999');
    expect(res.category).toBe('QUARANTINE');
    expect(res.e164).toBeNull();
  });

  it('recognizes already-canonical E.164 numbers as CLEAN', () => {
    const res = classifyLegacyPhone('+971501234567');
    expect(res.category).toBe('CLEAN');
    expect(res.e164).toBe('+971501234567');
  });

  it('detects duplicate lead collisions after normalization (Category D)', () => {
    const collisions = detectLeadCollisions([
      { id: 'lead-1', phone: '+971501234567' },
      { id: 'lead-2', phone: '0501234567' },
      { id: 'lead-3', phone: '+971559876543' },
    ]);
    expect(collisions.has('lead-1')).toBe(true);
    expect(collisions.has('lead-2')).toBe(true);
    expect(collisions.has('lead-3')).toBe(false);
  });
});
