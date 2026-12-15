import { describe, it, expect } from 'vitest';
import {
  splitCampaignOutreach,
  sanitizeOutreachText,
} from '../services/whatsapp/campaignMessageSplitter.fp';

describe('campaignMessageSplitter.fp', () => {
  it('always emits 3 separate ordered bubbles (GREETING, ICE_BREAKER, PROPERTY_INQUIRY)', () => {
    const bubbles = splitCampaignOutreach({
      leadName: 'Ahmed',
      community: 'DAMAC Hills 2',
      cluster: 'Vardon',
      seed: 101,
    });

    expect(bubbles).toHaveLength(3);
    expect(bubbles[0].step).toBe(1);
    expect(bubbles[0].kind).toBe('GREETING');
    expect(bubbles[0].delayBeforeSendMs).toBe(0);

    expect(bubbles[1].step).toBe(2);
    expect(bubbles[1].kind).toBe('ICE_BREAKER');
    expect(bubbles[1].delayBeforeSendMs).toBeGreaterThanOrEqual(3000);
    expect(bubbles[1].delayBeforeSendMs).toBeLessThanOrEqual(9500);

    expect(bubbles[2].step).toBe(3);
    expect(bubbles[2].kind).toBe('PROPERTY_INQUIRY');
    expect(bubbles[2].delayBeforeSendMs).toBeGreaterThanOrEqual(3000);
    expect(bubbles[2].delayBeforeSendMs).toBeLessThanOrEqual(9500);

    // Never concatenate all three into one bubble
    expect(bubbles[0].text).not.toContain(bubbles[1].text);
    expect(bubbles[1].text).not.toContain(bubbles[2].text);
  });

  it('computes typingDurationMs within [2500ms, 8500ms]', () => {
    const bubbles = splitCampaignOutreach({
      greeting: 'Hi there!',
      iceBreaker: 'Checking in on DAMAC Hills 2.',
      propertyInquiry: 'Are you looking to sell or lease your property in DAMAC Hills 2?',
      seed: 7,
    });

    for (const bubble of bubbles) {
      expect(bubble.typingDurationMs).toBeGreaterThanOrEqual(2500);
      expect(bubble.typingDurationMs).toBeLessThanOrEqual(8500);
    }
  });

  it('strips house/villa/plot numbers and agency branding per AEG-043-P while retaining community', () => {
    const sanitized = sanitizeOutreachText(
      'Hello from White Caves Real Estate LLC regarding Villa 123, Plot #45 in Vardon, DAMAC Hills 2.'
    );

    expect(sanitized).not.toMatch(/Villa\s*123/i);
    expect(sanitized).not.toMatch(/Plot\s*#?45/i);
    expect(sanitized).not.toMatch(/White\s*Caves/i);
    expect(sanitized).toContain('Vardon');
    expect(sanitized).toContain('DAMAC Hills 2');
  });
});
