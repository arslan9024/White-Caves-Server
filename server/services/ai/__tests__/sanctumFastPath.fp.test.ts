import { describe, expect, it } from 'vitest';
import { evaluateSanctumFastPath } from '../sanctumFastPath.fp';

describe('sanctumFastPath.fp', () => {
  it('handles availability, cheques, location, and viewing slots at Tier-0', () => {
    expect(evaluateSanctumFastPath({ message: 'Is this villa still available?', availableCount: 3 }).intent).toBe('AVAILABILITY_FAQ');
    expect(evaluateSanctumFastPath({ message: 'How many cheques?' }).intent).toBe('CHEQUES_FAQ');
    expect(evaluateSanctumFastPath({ message: 'Where is the location?' }).intent).toBe('LOCATION_FAQ');
    expect(evaluateSanctumFastPath({ message: 'Can I book a viewing slot tomorrow?' }).intent).toBe('VIEWING_SLOTS_FAQ');
  });

  it('falls through for complex negotiation queries', () => {
    const res = evaluateSanctumFastPath({ message: 'Can we negotiate a 15% discount with corporate lease terms?' });
    expect(res.handled).toBe(false);
    expect(res.intent).toBe('FALLTHROUGH');
    expect(res.zeroCostTier).toBeNull();
  });
});
