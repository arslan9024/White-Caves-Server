import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  SNAPSHOT_MANIFEST_FILENAME,
  selectValidSnapshotWithRollback,
  validateSnapshotManifest,
  writeSnapshotManifest,
} from './snapshotChecksum.service.js';
import { FleetAutoHealWatchdog, type VaultRollbackEvent } from './FleetAutoHealWatchdog.js';

const tempDirs: string[] = [];

function createTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function createValidSessionTree(sessionDir: string, token = 'v1'): void {
  fs.mkdirSync(path.join(sessionDir, 'Default', 'Local Storage'), { recursive: true });
  fs.mkdirSync(path.join(sessionDir, 'Default', 'IndexedDB'), { recursive: true });
  fs.writeFileSync(path.join(sessionDir, 'Default', 'Local Storage', 'data.ldb'), token, 'utf8');
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('snapshotChecksum.fp & FleetAutoHealWatchdog', () => {
  it('generates SHA-256 manifest, detects corruption, and rolls back to next newest valid snapshot', () => {
    const backupsRoot = createTempDir('wa-rollback-');
    const phoneDigits = '971500001111';
    const olderSnap = path.join(backupsRoot, phoneDigits, 'snap-1000');
    const newerSnap = path.join(backupsRoot, phoneDigits, 'snap-2000');

    createValidSessionTree(olderSnap, 'good-older');
    writeSnapshotManifest(olderSnap);

    createValidSessionTree(newerSnap, 'good-newer');
    writeSnapshotManifest(newerSnap);

    // Corrupt newerSnap after manifest was written
    fs.writeFileSync(
      path.join(newerSnap, 'Default', 'Local Storage', 'data.ldb'),
      'corrupted-bytes',
      'utf8',
    );

    const nowSec = Date.now() / 1000;
    fs.utimesSync(olderSnap, nowSec - 60, nowSec - 60);
    fs.utimesSync(newerSnap, nowSec - 5, nowSec - 5);

    expect(validateSnapshotManifest(newerSnap).valid).toBe(false);
    expect(validateSnapshotManifest(olderSnap).valid).toBe(true);

    const selection = selectValidSnapshotWithRollback(backupsRoot, phoneDigits);
    expect(selection.selected?.name).toBe('snap-1000');
    expect(selection.rolledBackFrom).toEqual(['snap-2000']);
  });

  it('detects zombie READY SIM via heartbeat probe, transitions out of READY, and emits vault rollback', async () => {
    const sessionsRoot = createTempDir('wa-sessions-');
    const backupsRoot = createTempDir('wa-backups-');
    const phoneDigits = '971500009999';

    // Create older valid snapshot and newer corrupted snapshot
    const olderSnap = path.join(backupsRoot, phoneDigits, 'snap-1000');
    const newerSnap = path.join(backupsRoot, phoneDigits, 'snap-2000');
    createValidSessionTree(olderSnap, 'valid-v1');
    writeSnapshotManifest(olderSnap);
    createValidSessionTree(newerSnap, 'valid-v2');
    writeSnapshotManifest(newerSnap);
    fs.rmSync(path.join(newerSnap, SNAPSHOT_MANIFEST_FILENAME));

    const nowSec = Date.now() / 1000;
    fs.utimesSync(olderSnap, nowSec - 60, nowSec - 60);
    fs.utimesSync(newerSnap, nowSec - 5, nowSec - 5);

    const staleEvents: string[] = [];
    const rollbackEvents: VaultRollbackEvent[] = [];
    const reconnectSim = vi.fn().mockResolvedValue({ status: 'READY' });

    const watchdog = new FleetAutoHealWatchdog({
      sessionsRoot,
      backupsRoot,
      getFleetEntries: () => [{ phoneDigits, role: 'MASTER', isPrimary: true, status: 'READY' }],
      reconnectSim,
      probeSimHeartbeat: async () => false,
      onSimStaleHeartbeat: (id) => staleEvents.push(id),
      onVaultRollback: (ev) => rollbackEvents.push(ev),
    });

    await watchdog.tick(Date.now());
    await watchdog.tick(Date.now() + 1_000);
    await watchdog.tick(Date.now() + 2_000);

    expect(staleEvents).toEqual([phoneDigits]);
    expect(reconnectSim).toHaveBeenCalledWith(phoneDigits, true);
    expect(rollbackEvents).toHaveLength(1);
    expect(rollbackEvents[0].rolledBackFrom).toEqual(['snap-2000']);
    expect(rollbackEvents[0].restoredSnapshot).toBe('snap-1000');
    expect(rollbackEvents[0].phoneDigits).toBe('***9999');
  });
});
