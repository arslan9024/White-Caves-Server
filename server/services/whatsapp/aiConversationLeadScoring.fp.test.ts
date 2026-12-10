import { describe, it, expect } from 'vitest';
import { extractLeadScoringAndNextAction } from './aiConversationLeadScoring.fp.js';

describe('aiConversationLeadScoring.fp', () => {
  it('scores landlord with title deed media as SEND_RERA_VALUATION', () => {
    const res = extractLeadScoringAndNextAction(
      'I own my villa in Vardon and want to rent out',
      120000,
      '2026-01-01',
      true
    );
    expect(res.intentRole).toBe('LANDLORD');
    expect(res.cluster).toBe('Vardon');
    expect(res.leadScore).toBe(100);
    expect(res.nextBestAction).toBe('SEND_RERA_VALUATION');
  });

  it('scores landlord without title deed media as REQUEST_TITLE_DEED_AND_PHOTOS', () => {
    const res = extractLeadScoringAndNextAction(
      'My unit in Juniper is available',
      95000,
      null,
      false
    );
    expect(res.intentRole).toBe('LANDLORD');
    expect(res.cluster).toBe('Juniper');
    expect(res.leadScore).toBe(85);
    expect(res.nextBestAction).toBe('REQUEST_TITLE_DEED_AND_PHOTOS');
  });

  it('scores tenant with budget and move-in date', () => {
    const res = extractLeadScoringAndNextAction(
      'Looking to rent in Mimosa for family',
      85000,
      '2026-02-01',
      false
    );
    expect(res.intentRole).toBe('TENANT');
    expect(res.cluster).toBe('Mimosa');
    expect(res.leadScore).toBe(100);
  });
});
