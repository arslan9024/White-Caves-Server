import path from 'node:path';
import { describe, expect, it } from 'vitest';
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
    const dir = resolveCanonicalSessionDir('/app', 'sim-0');
    expect(dir).toBe(path.resolve('/app', CANONICAL_AUTH_ROOT_DIR, 'session-sim-0'));
  });

  it('includes DevToolsActivePort and Crashpad/pending in lock paths', () => {
    const paths = buildSessionLockPaths('/app/.wwebjs_auth/session-sim-0');
    expect(paths.some((p) => p.endsWith('DevToolsActivePort'))).toBe(true);
    expect(paths.some((p) => p.endsWith(path.join('Crashpad', 'pending')))).toBe(true);
  });

  it('only matches Chromium PIDs belonging to .wwebjs_auth and session-<simId>', () => {
    const validCmd = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe --user-data-dir=C:\\app\\.wwebjs_auth\\session-sim-0';
    const userChrome = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe --profile-directory=Default';
    const otherSim = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe --user-data-dir=C:\\app\\.wwebjs_auth\\session-sim-1';

    expect(isOrphanChromiumCmdlineForSession(validCmd, 'sim-0')).toBe(true);
    expect(isOrphanChromiumCmdlineForSession(userChrome, 'sim-0')).toBe(false);
    expect(isOrphanChromiumCmdlineForSession(otherSim, 'sim-0')).toBe(false);

    const pids = filterOrphanChromiumPids(
      [
        { pid: 101, commandLine: validCmd },
        { pid: 102, commandLine: userChrome },
        { pid: 103, commandLine: otherSim },
      ],
      'sim-0'
    );
    expect(pids).toEqual([101]);
  });

  it('computes dynamic stagger delay under CPU/RAM pressure', () => {
    expect(computeDynamicStaggerDelayMs(1000, 0.5, 0.2)).toBe(1000);
    expect(computeDynamicStaggerDelayMs(1000, 0.15, 0.2)).toBe(1750);
    expect(computeDynamicStaggerDelayMs(1000, 0.5, 0.9)).toBe(1600);
  });
});
