import { describe, it, expect } from 'vitest';
import { CampaignControlRegistry } from './campaignControls.service.js';

describe('campaignControls.fp — Live Pause / Resume / Drain', () => {
  it('transitions campaign state between RUNNING, PAUSED, and DRAINING', () => {
    const reg = new CampaignControlRegistry();
    expect(reg.getState('dh2-part1')).toBe('STOPPED');
    expect(reg.resume('dh2-part1')).toBe('RUNNING');
    expect(reg.pause('dh2-part1')).toBe('PAUSED');
    expect(reg.drain('dh2-part1')).toBe('DRAINING');
  });
});
