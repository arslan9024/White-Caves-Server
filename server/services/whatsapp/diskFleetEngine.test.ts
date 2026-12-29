import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { discoverDiskSessions } from './fleetDiscovery.service.js';
import { cleanScopedLocks, matchScopedChromePids } from './fleetLockHygieneIo.service.js';
import { FLEET_MASTER_PHONE_DIGITS, FLEET_MASTER_SESSION_ID } from './fleet.constants.js';
import {
  archiveToRetiredVault,
  pruneRetiredVault,
  snapshotSessionVault,
} from './sessionSnapshotVault.service.js';

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('diskFleetEngine (4-function disk persistence)', () => {
  it('discoverDiskSessions sorts master first and ignores .retired', () => {
    const root = makeTempDir('fleet-disc-');
    fs.mkdirSync(path.join(root, 'session-971505110636'));
    fs.mkdirSync(path.join(root, FLEET_MASTER_SESSION_ID));
    fs.mkdirSync(path.join(root, 'session-971503869886'));
    fs.mkdirSync(path.join(root, '.retired-old'));

    const result = discoverDiskSessions(root);
    expect(result.map((r) => r.phoneDigits)).toEqual([
      'master',
      '971503869886',
      '971505110636',
    ]);
    expect(result[0]?.isMaster).toBe(true);
  });

  it('matchScopedChromePids filters only chrome processes referencing .wwebjs_auth/session-<phoneDigits>', () => {
    const procs = [
      { pid: 101, commandLine: `chrome.exe --user-data-dir=C:\\app\\.wwebjs_auth\\session-${FLEET_MASTER_PHONE_DIGITS}` },
      { pid: 102, commandLine: 'chrome.exe --user-data-dir=C:\\Users\\Me\\Chrome' },
      { pid: 103, commandLine: `node.exe server.ts .wwebjs_auth\\session-${FLEET_MASTER_PHONE_DIGITS}` },
      { pid: 104, commandLine: 'chrome.exe --user-data-dir=C:\\app\\.wwebjs_auth\\session-971505110636' },
    ];
    expect(matchScopedChromePids(procs, FLEET_MASTER_PHONE_DIGITS)).toEqual([101]);
    expect(matchScopedChromePids(procs)).toEqual([101, 104]);
  });

  it('cleanScopedLocks removes Singleton* locks', () => {
    const sessionDir = makeTempDir('fleet-lock-');
    fs.writeFileSync(path.join(sessionDir, 'SingletonLock'), '1');
    fs.writeFileSync(path.join(sessionDir, 'SingletonCookie'), '1');
    fs.writeFileSync(path.join(sessionDir, 'keep.txt'), 'ok');

    const res = cleanScopedLocks(sessionDir);
    expect(res.removed).toHaveLength(2);
    expect(res.errors).toHaveLength(0);
    expect(fs.existsSync(path.join(sessionDir, 'keep.txt'))).toBe(true);
  });

  it('snapshotSessionVault retains 3 generations and skips lockfiles', () => {
    const sessionDir = makeTempDir('fleet-sess-');
    const backupsRoot = makeTempDir('fleet-bkp-');
    fs.writeFileSync(path.join(sessionDir, 'SingletonLock'), 'lock');
    fs.writeFileSync(path.join(sessionDir, 'data.json'), '{"ok":true}');

    for (let i = 1; i <= 4; i++) {
      const snap = snapshotSessionVault(sessionDir, backupsRoot, FLEET_MASTER_PHONE_DIGITS, 1000 + i * 10);
      expect(snap).not.toBeNull();
      if (snap) {
        const t = new Date(1000 + i * 1000);
        fs.utimesSync(snap, t, t);
        expect(fs.existsSync(path.join(snap, 'SingletonLock'))).toBe(false);
        expect(fs.existsSync(path.join(snap, 'data.json'))).toBe(true);
      }
    }

    const dirs = fs.readdirSync(path.join(backupsRoot, FLEET_MASTER_PHONE_DIGITS));
    expect(dirs).toHaveLength(3);
  });

  it('archiveToRetiredVault moves backup to .retired and prunes >30d archives', () => {
    const backupsRoot = makeTempDir('fleet-ret-');
    const workerDir = path.join(backupsRoot, '971505110636', 'snap-1');
    fs.mkdirSync(workerDir, { recursive: true });

    const retiredOld = path.join(backupsRoot, '.retired', 'old-971505110636');
    fs.mkdirSync(retiredOld, { recursive: true });
    const oldDate = new Date(Date.now() - 35 * 24 * 60 * 60 * 1000);
    fs.utimesSync(retiredOld, oldDate, oldDate);

    const archived = archiveToRetiredVault(backupsRoot, '971505110636');
    expect(archived).not.toBeNull();
    expect(fs.existsSync(path.join(backupsRoot, '971505110636'))).toBe(false);
    expect(fs.existsSync(retiredOld)).toBe(false);
    expect(pruneRetiredVault(backupsRoot)).toBe(0);
  });
});
