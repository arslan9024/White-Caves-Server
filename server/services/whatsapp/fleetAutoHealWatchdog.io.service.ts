/**
 * fleetAutoHealWatchdog.io.service.ts — Filesystem I/O helper for rotating watchdog snapshots.
 * Separated from fleetAutoHealWatchdog.fp.ts to preserve strict AEG-063 / AEG-042 layer boundaries.
 */

import fs from 'node:fs';
import path from 'node:path';
import { shouldCopySnapshotPath } from './fleetAutoHealWatchdog.fp.js';
import { writeSnapshotManifest } from './snapshotChecksum.service.js';

export function writeAndPruneRotatingSnapshot(params: {
  sessionDir: string;
  simBackupDir: string;
  snapName: string;
  maxRetained: number;
}): string {
  fs.mkdirSync(params.simBackupDir, { recursive: true });
  const snapPath = path.join(params.simBackupDir, params.snapName);
  fs.cpSync(params.sessionDir, snapPath, {
    recursive: true,
    force: true,
    filter: shouldCopySnapshotPath,
  });
  writeSnapshotManifest(snapPath);

  const dirs = fs
    .readdirSync(params.simBackupDir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => {
      const full = path.join(params.simBackupDir, d.name);
      return { full, mtimeMs: fs.statSync(full).mtimeMs };
    })
    .sort((a, b) => b.mtimeMs - a.mtimeMs);

  for (const old of dirs.slice(params.maxRetained)) {
    fs.rmSync(old.full, { recursive: true, force: true });
  }

  return snapPath;
}
