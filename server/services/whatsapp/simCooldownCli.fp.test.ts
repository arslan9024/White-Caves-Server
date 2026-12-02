import { describe, it, expect } from 'vitest';
import { formatSimCooldownStatus } from './simCooldownCli.fp.js';

describe('simCooldownCli.fp — SIM Cooldown & Hourly Counter Inspector', () => {
  it('formats READY and COOLDOWN states accurately', () => {
    const now = 1_700_000_000_000;
    expect(formatSimCooldownStatus('+971553633595', now + 60_000, 5, now)).toBe(
      '+971553633595: COOLDOWN (60s remaining) | hourlySent=5',
    );
    expect(formatSimCooldownStatus('+971553633595', 0, 2, now)).toBe(
      '+971553633595: READY | hourlySent=2',
    );
  });
});
