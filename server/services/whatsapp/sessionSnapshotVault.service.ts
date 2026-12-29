/**
 * sessionSnapshotVault.fp.ts — 3-generation rotating session snapshot writer
 * (skipping Chromium lockfiles) and `.retired` archive-on-remove with 30-day pruning.
 * AEG-042 (<350 lines) | AEG-046 (pure *.fp.ts)
 */

import fs from 'node:fs';
import path from 'node:path';
import { CHROMIUM_LOCK_FILES } from './fleetLockHygieneIo.service.js';

const LOCK_SET = new Set<string>(CHROMIUM_LOCK_FILES);
const MAX_GENERATIONS = 3;
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * Snapshots a healthy session directory into `.wwebjs_auth_backups/<phoneDigits>/snap-<ts>`
 * while skipping Chromium lockfiles, retaining only the latest 3 generations.
 */
export function snapshotSessionVault(
  sessionDir: string,
  backupsRoot: string,
  phoneDigits: string,
  nowMs = Date.now(),
): string | null {
  const safeId = phoneDigits.replace(/[^a-zA-Z0-9_-]/g, '');
  if (!safeId || !sessionDir || !fs.existsSync(sessionDir)) {
    return null;
  }

  const simBackupDir = path.join(backupsRoot, safeId);
  fs.mkdirSync(simBackupDir, { recursive: true });

  const snapPath = path.join(simBackupDir, `snap-${nowMs}`);
  fs.cpSync(sessionDir, snapPath, {
    recursive: true,
    force: true,
    filter: (src) => !LOCK_SET.has(path.basename(src)),
  });

  const dirs = fs
    .readdirSync(simBackupDir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => {
      const full = path.join(simBackupDir, d.name);
      return { full, mtimeMs: fs.statSync(full).mtimeMs };
    })
    .sort((a, b) => b.mtimeMs - a.mtimeMs);

  for (const old of dirs.slice(MAX_GENERATIONS)) {
    fs.rmSync(old.full, { recursive: true, force: true });
  }

  return snapPath;
}

/**
 * Moves the latest snapshot for `phoneDigits` into `.wwebjs_auth_backups/.retired/<phoneDigits>-<ts>/`
 * and prunes `.retired` archives older than 30 days.
 */
export function archiveToRetiredVault(
  backupsRoot: string,
  phoneDigits: string,
  nowMs = Date.now(),
): string | null {
  const safeId = phoneDigits.replace(/[^a-zA-Z0-9_-]/g, '');
  const simBackupDir = path.join(backupsRoot, safeId);
  const retiredRoot = path.join(backupsRoot, '.retired');
  fs.mkdirSync(retiredRoot, { recursive: true });

  let archivedPath: string | null = null;
  if (safeId && fs.existsSync(simBackupDir)) {
    const retiredTarget = path.join(retiredRoot, `${safeId}-${nowMs}`);
    fs.renameSync(simBackupDir, retiredTarget);
    archivedPath = retiredTarget;
  }

  pruneRetiredVault(backupsRoot, nowMs);
  return archivedPath;
}

export function pruneRetiredVault(backupsRoot: string, nowMs = Date.now()): number {
  const retiredRoot = path.join(backupsRoot, '.retired');
  if (!fs.existsSync(retiredRoot)) return 0;

  let pruned = 0;
  for (const entry of fs.readdirSync(retiredRoot, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const full = path.join(retiredRoot, entry.name);
    try {
      const stat = fs.statSync(full);
      if (nowMs - stat.mtimeMs > THIRTY_DAYS_MS) {
        fs.rmSync(full, { recursive: true, force: true });
        pruned += 1;
      }
    } catch {
      // Skip unreadable entry
    }
  }
  return pruned;
}
