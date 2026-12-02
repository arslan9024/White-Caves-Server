import { describe, it, expect } from 'vitest';
import {
  extractCluster,
  extractBudget,
  extractBedrooms,
  extractMoveIn,
  extractPreferences,
} from './preferenceExtractor.fp';

describe('preferenceExtractor.fp', () => {
  it('extracts known DAMAC Hills 2 / Akoya clusters', () => {
    expect(extractCluster('Looking for a villa in Pacifica')).toBe('Pacifica');
    expect(extractCluster('Do you have anything in Claret or Juniper?')).toBe('Claret');
    expect(extractCluster('Interested in DAMAC Hills 2')).toBe('DAMAC Hills 2');
    expect(extractCluster('No preference mentioned')).toBeNull();
  });

  it('extracts budget with k, M, and AED formats and infers period', () => {
    expect(extractBudget('My budget is 95k per year')).toEqual({
      amountAed: 95_000,
      raw: '95k',
      period: 'annual',
    });

    expect(extractBudget('Looking to buy around 1.4M AED')).toEqual({
      amountAed: 1_400_000,
      raw: '1.4M',
      period: 'sale',
    });

    expect(extractBudget('Can pay AED 8,500 monthly')).toEqual({
      amountAed: 8_500,
      raw: 'AED 8,500',
      period: 'monthly',
    });
  });

  it('extracts bedroom counts including studio and word numbers', () => {
    expect(extractBedrooms('Need a 3BR townhouse')).toBe(3);
    expect(extractBedrooms('Looking for four bedroom villa')).toBe(4);
    expect(extractBedrooms('Just a studio apartment')).toBe(0);
    expect(extractBedrooms('Hello, send details')).toBeNull();
  });

  it('extracts move-in timelines and urgency', () => {
    expect(extractMoveIn('We want to move in immediately')).toEqual({
      raw: 'immediately',
      normalized: 'immediate',
      urgency: 'immediate',
    });

    expect(extractMoveIn('Planning for next month')).toEqual({
      raw: 'next month',
      normalized: 'next month',
      urgency: 'short_term',
    });

    expect(extractMoveIn('Moving in 15 May 2026')).toEqual({
      raw: '15 May 2026',
      normalized: '15 may 2026',
      urgency: 'scheduled',
    });
  });

  it('extracts all four preferences from a full inbound reply', () => {
    const result = extractPreferences(
      'Hi Nina, looking for a 3BR in Vardon, budget 110k/yr, moving next month.',
    );

    expect(result.cluster).toBe('Vardon');
    expect(result.bedrooms).toBe(3);
    expect(result.budget).toEqual({
      amountAed: 110_000,
      raw: '110k',
      period: 'annual',
    });
    expect(result.moveIn).toEqual({
      raw: 'next month',
      normalized: 'next month',
      urgency: 'short_term',
    });
    expect(result.hasAnyPreference).toBe(true);
    expect(result.confidence).toBe(1);
  });
});
