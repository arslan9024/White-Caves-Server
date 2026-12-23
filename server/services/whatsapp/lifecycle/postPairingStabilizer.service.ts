// ============================================================================
// FILE: server/services/whatsapp/lifecycle/postPairingStabilizer.service.ts
// AEGIS V6.0 | Post-Pairing Disk-Flush & Stability Service (AEG-042/046)
// ============================================================================

import fs from 'node:fs/promises';
import path from 'node:path';

export const POST_AUTH_FLUSH_DELAY_MS = 4_500;
export const READY_STABILITY_WINDOW_MS = 10_000;

export type PostPairingStage = 'SYNCING' | 'PERSISTING_SESSION' | 'READY';

export interface LocalAuthArtifactCheck {
  readonly ok: boolean;
  readonly hasIndexedDb: boolean;
  readonly hasLocalStorage: boolean;
  readonly reason?: string;
}

async function hasNonEmptyDirectory(dirPath: string): Promise<boolean> {
  try {
    const stat = await fs.stat(dirPath);
    if (!stat.isDirectory()) return false;
    const entries = await fs.readdir(dirPath);
    return entries.length > 0;
  } catch {
    return false;
  }
}

/**
 * Validates that Chromium has flushed non-empty `Default/IndexedDB` and
 * `Default/Local Storage` artifacts to disk before promoting to `READY`.
 */
export async function verifyLocalAuthArtifacts(
  sessionDir: string,
): Promise<LocalAuthArtifactCheck> {
  const indexedDbDir = path.join(sessionDir, 'Default', 'IndexedDB');
  const localStorageDir = path.join(sessionDir, 'Default', 'Local Storage');

  const [hasIndexedDb, hasLocalStorage] = await Promise.all([
    hasNonEmptyDirectory(indexedDbDir),
    hasNonEmptyDirectory(localStorageDir),
  ]);

  if (!hasIndexedDb || !hasLocalStorage) {
    return {
      ok: false,
      hasIndexedDb,
      hasLocalStorage,
      reason: !hasIndexedDb
        ? 'Missing or empty Default/IndexedDB'
        : 'Missing or empty Default/Local Storage',
    };
  }

  return { ok: true, hasIndexedDb, hasLocalStorage };
}

/**
 * Pure state-transition function for post-pairing persistence gating.
 */
export function computePostPairingStage(
  hasAuth: boolean,
  hasReady: boolean,
  artifactsValid: boolean,
  stabilityElapsedMs: number,
): PostPairingStage {
  if (!hasAuth || !hasReady) {
    return 'SYNCING';
  }
  if (!artifactsValid || stabilityElapsedMs < READY_STABILITY_WINDOW_MS) {
    return 'PERSISTING_SESSION';
  }
  return 'READY';
}
