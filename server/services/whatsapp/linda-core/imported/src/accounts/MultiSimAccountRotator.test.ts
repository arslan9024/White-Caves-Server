import fs from 'fs';
import os from 'os';
import path from 'path';
import { describe, it, expect, afterEach } from 'vitest';
import { MultiSimAccountRotator } from './MultiSimAccountRotator.js';

describe('MultiSimAccountRotator — Disk Persistence & Daily/Hourly Caps', () => {
  const tempFile = path.join(os.tmpdir(), `sim-rotator-test-${Date.now()}.json`);

  afterEach(() => {
    if (fs.existsSync(tempFile)) fs.unlinkSync(tempFile);
  });

  it('persists hourly and daily send counts across restarts', () => {
    const now = Date.now();
    const r1 = new MultiSimAccountRotator({ maxHourlySends: 18, maxDailySends: 100, persistPath: tempFile });
    r1.recordSend('+971553633595', now);
    r1.recordSend('+971553633595', now - 1000);

    const r2 = new MultiSimAccountRotator({ maxHourlySends: 18, maxDailySends: 100, persistPath: tempFile });
    expect(r2.getHourlyCount('+971553633595', now)).toBe(2);
    expect(r2.getDailyCount('+971553633595', now)).toBe(2);

    r2.resetPhone('+971553633595');
    const r3 = new MultiSimAccountRotator({ maxHourlySends: 18, maxDailySends: 100, persistPath: tempFile });
    expect(r3.getHourlyCount('+971553633595', now)).toBe(0);
  });
});
