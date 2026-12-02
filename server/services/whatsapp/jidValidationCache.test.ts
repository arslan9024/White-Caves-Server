import fs from 'fs';
import os from 'os';
import path from 'path';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { JidValidationCache } from './jidValidationCache.js';

describe('JidValidationCache — 7-day TTL & 2x Quarantine', () => {
  const tempFile = path.join(os.tmpdir(), `jid-cache-test-${Date.now()}.json`);

  afterEach(() => {
    if (fs.existsSync(tempFile)) fs.unlinkSync(tempFile);
  });

  it('caches valid JIDs for 7 days without repeat lookups', async () => {
    const cache = new JidValidationCache({ persistPath: tempFile });
    const lookup = vi.fn().mockResolvedValue([{ exists: true }]);

    const r1 = await cache.checkJid('971501112233@c.us', lookup);
    const r2 = await cache.checkJid('971501112233@c.us', lookup);

    expect(r1).toEqual({ exists: true, quarantined: false, cached: false });
    expect(r2).toEqual({ exists: true, quarantined: false, cached: true });
    expect(lookup).toHaveBeenCalledTimes(1);
  });

  it('quarantines a JID after 2 failed onWhatsApp checks and persists across restarts', async () => {
    const cache1 = new JidValidationCache({ persistPath: tempFile });
    const lookup = vi.fn().mockResolvedValue([{ exists: false }]);

    const r1 = await cache1.checkJid('971509998877@c.us', lookup);
    expect(r1).toEqual({ exists: false, quarantined: false, cached: false });

    const r2 = await cache1.checkJid('971509998877@c.us', lookup);
    expect(r2).toEqual({ exists: false, quarantined: true, cached: false });

    const cache2 = new JidValidationCache({ persistPath: tempFile });
    const r3 = await cache2.checkJid('971509998877@c.us', lookup);
    expect(r3).toEqual({ exists: false, quarantined: true, cached: true });
    expect(lookup).toHaveBeenCalledTimes(2);
  });
});
