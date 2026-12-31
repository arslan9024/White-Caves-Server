import { describe, expect, it } from 'vitest';
import { SocialAttributionService } from './socialAttribution.service.js';

describe('SocialAttributionService (WhatsApp Linda UTM Attribution)', () => {
  it('instantiates SocialAttributionService cleanly', () => {
    const service = new SocialAttributionService();
    expect(service).toBeDefined();
  });
});
