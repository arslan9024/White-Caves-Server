import { describe, it, expect } from 'vitest';
import { formatEodCampaignSummary } from './eodSummary.fp.js';

describe('eodSummary.fp — 20:35 GST End-of-Day Summary', () => {
  it('formats EOD campaign summary cleanly for MD WhatsApp / TUI', () => {
    const msg = formatEodCampaignSummary({
      dateGst: '2026-12-02',
      sent: 75,
      delivered: 72,
      replied: 9,
      failed: 3,
      connectedSims: 6,
      totalSims: 11,
    });
    expect(msg).toContain('2026-12-02 GST');
    expect(msg).toContain('Sent: 75');
    expect(msg).toContain('6/11 SIMs connected');
  });
});
