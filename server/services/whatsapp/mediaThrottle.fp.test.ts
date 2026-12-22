import { describe, it, expect } from 'vitest';
import { MediaAttachmentThrottle } from './mediaThrottle.service.js';

describe('mediaThrottle.fp — Per-SIM Media/Brochure Rate Throttling', () => {
  it('enforces 120s cooldown between media attachments per SIM', () => {
    const t = new MediaAttachmentThrottle();
    const t0 = 1_700_000_000_000;
    expect(t.canSendMedia('+971553633595', t0)).toBe(true);
    t.recordMediaSend('+971553633595', t0);
    expect(t.canSendMedia('+971553633595', t0 + 30_000)).toBe(false);
    expect(t.canSendMedia('+971553633595', t0 + 120_000)).toBe(true);
  });
});
