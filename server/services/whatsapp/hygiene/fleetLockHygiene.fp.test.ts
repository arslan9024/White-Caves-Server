import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { FLEET_MASTER_PHONE_DIGITS } from '../fleet.constants.js';
import {
  buildSessionLockPaths,
  CANONICAL_AUTH_ROOT_DIR,
  computeDynamicStaggerDelayMs,
  filterOrphanChromiumPids,
  isOrphanChromiumCmdlineForSession,
  resolveCanonicalSessionDir,
} from './fleetLockHygiene.fp.js';

describe('fleetLockHygiene.fp', () => {
  it('resolves canonical .wwebjs_auth session dir', () => {
    const dir = resolveCanonicalSessionDir('/app', FLEET_MASTER_PHONE_DIGITS);
    expect(dir).toBe(path.resolve('/app', CANONICAL_AUTH_ROOT_DIR, `session-${FLEET_MASTER_PHONE_DIGITS}`));
  });

  it('includes DevToolsActivePort and Crashpad/pending in lock paths', () => {
    const paths = buildSessionLockPaths(`/app/.wwebjs_auth/session-${FLEET_MASTER_PHONE_DIGITS}`);
    expect(paths.some((p) => p.endsWith('DevToolsActivePort'))).toBe(true);
    expect(paths.some((p) => p.endsWith(path.join('Crashpad', 'pending')))).toBe(true);
  });

  it('only matches Chromium PIDs belonging to .wwebjs_auth and session-<phoneDigits>', () => {
    const validCmd = `C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe --user-data-dir=C:\\app\\.wwebjs_auth\\session-${FLEET_MASTER_PHONE_DIGITS}`;
    const userChrome = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe --profile-directory=Default';
    const otherSim = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe --user-data-dir=C:\\app\\.wwebjs_auth\\session-971505110636';

    expect(isOrphanChromiumCmdlineForSession(validCmd, FLEET_MASTER_PHONE_DIGITS)).toBe(true);
    expect(isOrphanChromiumCmdlineForSession(userChrome, FLEET_MASTER_PHONE_DIGITS)).toBe(false);
    expect(isOrphanChromiumCmdlineForSession(otherSim, FLEET_MASTER_PHONE_DIGITS)).toBe(false);

    const pids = filterOrphanChromiumPids(
      [
        { pid: 101, commandLine: validCmd },
        { pid: 102, commandLine: userChrome },
        { pid: 103, commandLine: otherSim },
      ],
      FLEET_MASTER_PHONE_DIGITS
    );
    expect(pids).toEqual([101]);
  });

  it('computes dynamic stagger delay under CPU/RAM pressure', () => {
    expect(computeDynamicStaggerDelayMs(1000, 0.5, 0.2)).toBe(1000);
    expect(computeDynamicStaggerDelayMs(1000, 0.15, 0.2)).toBe(1750);
    expect(computeDynamicStaggerDelayMs(1000, 0.5, 0.9)).toBe(1600);
  });
});
