import { describe, it, expect } from 'vitest';
import { isDncOptOutKeyword } from './campaignGuardrails.fp.js';

describe('campaignGuardrails.fp — Arabic & English DNC Opt-Out Keywords', () => {
  it('detects Arabic opt-out keywords (توقف, لا ترسل, الغاء, إلغاء, لا)', () => {
    expect(isDncOptOutKeyword('توقف')).toBe(true);
    expect(isDncOptOutKeyword('لا ترسل')).toBe(true);
    expect(isDncOptOutKeyword('الغاء')).toBe(true);
    expect(isDncOptOutKeyword('إلغاء')).toBe(true);
    expect(isDncOptOutKeyword('لا')).toBe(true);
  });

  it('detects English opt-out keywords (stop, unsubscribe) and ignores normal replies', () => {
    expect(isDncOptOutKeyword('STOP')).toBe(true);
    expect(isDncOptOutKeyword('Please unsubscribe me')).toBe(true);
    expect(isDncOptOutKeyword('Yes, I am interested in selling')).toBe(false);
  });
});
