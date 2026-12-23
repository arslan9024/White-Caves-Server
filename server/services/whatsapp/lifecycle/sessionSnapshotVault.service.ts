// ============================================================================
// FILE: server/services/whatsapp/lifecycle/sessionSnapshotVault.service.ts
// AEGIS V6.0 | Verified Master Session Snapshot Vault (OOP, AEG-042/046)
// ============================================================================

import fs from 'node:fs/promises';
import path from 'node:path';
import { verifyLocalAuthArtifacts } from './postPairingStabilizer.service.js';

export const DEFAULT_MASTER_AUTH_DIR = '.wwebjs_auth/session-master';
export const DEFAULT_VERIFIED_SNAPSHOT_DIR = '.wwebjs_auth_backups/session-master-verified';

const EXCLUDED_LOCK_PREFIXES = ['Singleton'];
const EXCLUDED_DIRS = new Set(['Cache', 'Code Cache', 'GPUCache']);

export interface SnapshotVaultResult {
  readonly ok: boolean;
  readonly status: 'SNAPSHOT_SAVED' | 'RESTORED_FROM_VAULT' | 'SKIPPED' | 'FAILED';
  readonly reason?: string;
}

function shouldExcludeEntry(name: string): boolean {
  if (EXCLUDED_DIRS.has(name)) return true;
  return EXCLUDED_LOCK_PREFIXES.some((prefix) => name.startsWith(prefix));
}

async function copyFilteredDir(src: string, dest: string): Promise<void> {
  await fs.mkdir(dest, { recursive: true });
  const entries = await fs.readdir(src, { withFileTypes: true });
  for (const entry of entries) {
    if (shouldExcludeEntry(entry.name)) continue;
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      await copyFilteredDir(srcPath, destPath);
    } else if (entry.isFile()) {
      await fs.copyFile(srcPath, destPath);
    }
  }
}

export class SessionSnapshotVaultService {
  private readonly masterDir: string;
  private readonly snapshotDir: string;

  constructor(
    masterDir = path.resolve(process.cwd(), DEFAULT_MASTER_AUTH_DIR),
    snapshotDir = path.resolve(process.cwd(), DEFAULT_VERIFIED_SNAPSHOT_DIR),
  ) {
    this.masterDir = masterDir;
    this.snapshotDir = snapshotDir;
  }

  /**
   * Atomically snapshots `.wwebjs_auth/session-master` (excluding `Singleton*` locks
   * and `Cache/`) to `.wwebjs_auth_backups/session-master-verified/` after READY.
   */
  public async snapshotVerifiedMaster(): Promise<SnapshotVaultResult> {
    const check = await verifyLocalAuthArtifacts(this.masterDir);
    if (!check.ok) {
      return { ok: false, status: 'SKIPPED', reason: check.reason };
    }

    const stagingDir = `${this.snapshotDir}.tmp-${Date.now()}`;
    try {
      await copyFilteredDir(this.masterDir, stagingDir);
      await fs.rm(this.snapshotDir, { recursive: true, force: true });
      await fs.rename(stagingDir, this.snapshotDir);
      return { ok: true, status: 'SNAPSHOT_SAVED' };
    } catch (err) {
      await fs.rm(stagingDir, { recursive: true, force: true }).catch(() => undefined);
      return {
        ok: false,
        status: 'FAILED',
        reason: err instanceof Error ? err.message : 'Snapshot write failed',
      };
    }
  }

  /**
   * Auto-restores `.wwebjs_auth/session-master` from `session-master-verified` on boot
   * if IndexedDB/LocalStorage artifacts are missing or corrupted.
   */
  public async restoreMasterIfCorrupted(): Promise<SnapshotVaultResult> {
    const liveCheck = await verifyLocalAuthArtifacts(this.masterDir);
    if (liveCheck.ok) {
      return { ok: true, status: 'SKIPPED', reason: 'Live master artifacts valid' };
    }

    const backupCheck = await verifyLocalAuthArtifacts(this.snapshotDir);
    if (!backupCheck.ok) {
      return { ok: false, status: 'SKIPPED', reason: 'No verified snapshot available' };
    }

    try {
      await fs.rm(this.masterDir, { recursive: true, force: true });
      await copyFilteredDir(this.snapshotDir, this.masterDir);
      return { ok: true, status: 'RESTORED_FROM_VAULT' };
    } catch (err) {
      return {
        ok: false,
        status: 'FAILED',
        reason: err instanceof Error ? err.message : 'Snapshot restore failed',
      };
    }
  }
}

export const sessionSnapshotVaultService = new SessionSnapshotVaultService();
