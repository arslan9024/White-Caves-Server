import { describe, it, expect } from 'vitest';
import { extractVoiceNotePreferences } from './voiceNoteSummary.fp.js';

describe('voiceNoteSummary.fp', () => {
  it('extracts bedrooms and AED budget in millions or thousands', () => {
    expect(extractVoiceNotePreferences('Looking for a 3BR townhouse around 1.8m in Vardon')).toEqual({
      normalizedText: 'Looking for a 3BR townhouse around 1.8m in Vardon',
      bedrooms: 3,
      budgetAed: 1_800_000,
    });

    expect(extractVoiceNotePreferences('Need 4 bedroom villa rent 140k')).toEqual({
      normalizedText: 'Need 4 bedroom villa rent 140k',
      bedrooms: 4,
      budgetAed: 140_000,
    });
  });

  it('handles transcripts without explicit budget or bedrooms', () => {
    expect(extractVoiceNotePreferences('  Please call me back  ')).toEqual({
      normalizedText: 'Please call me back',
      bedrooms: null,
      budgetAed: null,
    });
  });
});
