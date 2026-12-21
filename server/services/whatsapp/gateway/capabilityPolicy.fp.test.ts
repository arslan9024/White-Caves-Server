import { describe, expect, it } from 'vitest';
import {
  assertCapabilityAllowed,
  isDutyHoursGst,
  maskPhoneAeg043p,
  WhatsAppCapabilityPolicyError,
} from './capabilityPolicy.fp.js';

describe('capabilityPolicy.fp', () => {
  it('blocks deprecated Buttons, List, automated logout, and bulkAddParticipants', () => {
    for (const blocked of ['Buttons', 'List', 'logout', 'bulkAddParticipants'] as const) {
      expect(() => assertCapabilityAllowed(blocked)).toThrow(WhatsAppCapabilityPolicyError);
    }
  });

  it('allows safe capabilities such as Poll, Location, destroy, and getWWebVersion', () => {
    expect(assertCapabilityAllowed('Poll')).toBe('Poll');
    expect(assertCapabilityAllowed('Location')).toBe('Location');
    expect(assertCapabilityAllowed('destroy')).toBe('destroy');
    expect(assertCapabilityAllowed('getWWebVersion')).toBe('getWWebVersion');
  });

  it('masks phone numbers per AEG-043-P and evaluates GST duty hours (08:00-20:00)', () => {
    expect(maskPhoneAeg043p('+971505760056')).toBe('***0056');
    expect(isDutyHoursGst(11)).toBe(true);
    expect(isDutyHoursGst(21)).toBe(false);
  });
});
