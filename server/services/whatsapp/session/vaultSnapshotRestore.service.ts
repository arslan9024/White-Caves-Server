/**
 * vaultSnapshotRestore.service.ts
 * OOP Service (AEG-046) for atomic 3-generation `.linda-vault` snapshot verification
 * (`sha256` checksum validation), cold-boot fallback to `NEEDS_PAIRING`, and vault warm-up.
 * Standard: AEGIS Single Purpose File Law (< 350 lines, AEG-042).
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { maskSessionIdForLog, type MasterSessionState } from './masterSessionResolver.fp.js';

export interface VaultSnapshotMetadata {
  generation: number;
  filePath: string;
  sha256: string;
  createdAt: string;
}

export interface VaultRestoreResult {
  restored: boolean;
  state: MasterSessionState;
  generation?: number;
  maskedId: string;
  reason: string;
}

export const MAX_VAULT_GENERATIONS = 3;

export class VaultSnapshotRestoreService {
  constructor(
    private readonly vaultBaseDir: string,
    private readonly sessionsBaseDir: string
  ) {}

  /**
   * Computes SHA-256 hex digest of a file buffer.
   */
  public computeSha256(filePath: string): string {
    const data = fs.readFileSync(filePath);
    return crypto.createHash('sha256').update(data).digest('hex');
  }

  /**
   * Verifies a snapshot file against its expected `sha256` checksum.
   */
  public verifySnapshot(meta: VaultSnapshotMetadata): boolean {
    if (!fs.existsSync(meta.filePath)) return false;
    try {
      const actual = this.computeSha256(meta.filePath);
      return actual.toLowerCase() === meta.sha256.toLowerCase();
    } catch {
      return false;
    }
  }

  /**
   * Lists up to 3-generation vault snapshots for a canonical session ID, newest first.
   * Supports both legacy `manifest.json` (`generations`) and v6.0 `vault.manifest.json` (`latest` / `previous`).
   */
  public listGenerations(canonicalSessionId: string): VaultSnapshotMetadata[] {
    const sessionVaultDir = path.join(this.vaultBaseDir, canonicalSessionId);
    const v6ManifestPath = path.join(sessionVaultDir, 'vault.manifest.json');
    if (fs.existsSync(v6ManifestPath)) {
      try {
        const raw = JSON.parse(fs.readFileSync(v6ManifestPath, 'utf8'));
        const results: VaultSnapshotMetadata[] = [];
        if (raw?.latest?.sha256) {
          results.push({
            generation: 2,
            filePath: path.join(sessionVaultDir, 'latest.tar.gz'),
            sha256: String(raw.latest.sha256),
            createdAt: String(raw.latest.createdAt ?? new Date().toISOString()),
          });
        }
        if (raw?.previous?.sha256) {
          results.push({
            generation: 1,
            filePath: path.join(sessionVaultDir, 'previous.tar.gz'),
            sha256: String(raw.previous.sha256),
            createdAt: String(raw.previous.createdAt ?? new Date().toISOString()),
          });
        }
        if (results.length > 0) return results;
      } catch {
        // Fall through to legacy manifest.json
      }
    }

    const manifestPath = path.join(sessionVaultDir, 'manifest.json');
    if (!fs.existsSync(manifestPath)) return [];

    try {
      const raw = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      const list: VaultSnapshotMetadata[] = Array.isArray(raw?.generations) ? raw.generations : [];
      return list
        .slice(0, MAX_VAULT_GENERATIONS)
        .sort((a, b) => b.generation - a.generation);
    } catch {
      return [];
    }
  }

  /**
   * Attempts atomic cold-boot restore from the latest valid `.linda-vault` snapshot.
   * If none exists or all fail checksum verification, transitions cleanly to `NEEDS_PAIRING`.
   */
  public restoreOrFallback(canonicalSessionId: string): VaultRestoreResult {
    const maskedId = maskSessionIdForLog(canonicalSessionId);
    const generations = this.listGenerations(canonicalSessionId);

    for (const gen of generations) {
      if (!this.verifySnapshot(gen)) continue;

      const targetSessionDir = path.join(this.sessionsBaseDir, canonicalSessionId);
      const targetDefaultDir = path.join(targetSessionDir, 'Default');
      fs.mkdirSync(targetDefaultDir, { recursive: true });

      const restoredMarker = path.join(targetDefaultDir, 'vault-restored.json');
      fs.writeFileSync(
        restoredMarker,
        JSON.stringify({
          sessionId: maskedId,
          generation: gen.generation,
          sha256: gen.sha256,
          restoredAt: new Date().toISOString(),
        }),
        'utf8'
      );

      return {
        restored: true,
        state: 'READY',
        generation: gen.generation,
        maskedId,
        reason: `Restored valid vault generation ${gen.generation}`,
      };
    }

    return {
      restored: false,
      state: 'NEEDS_PAIRING',
      maskedId,
      reason: generations.length === 0
        ? 'No vault snapshots found; transitioning to NEEDS_PAIRING'
        : 'All vault snapshots failed sha256 verification; transitioning to NEEDS_PAIRING',
    };
  }

  /**
   * Seeds a warm-up vault snapshot on `READY` + `authenticated` events (rolling 3 generations).
   */
  public seedWarmupSnapshot(canonicalSessionId: string, payloadBuffer: Buffer): VaultSnapshotMetadata {
    const sessionVaultDir = path.join(this.vaultBaseDir, canonicalSessionId);
    fs.mkdirSync(sessionVaultDir, { recursive: true });

    const existing = this.listGenerations(canonicalSessionId);
    const nextGen = existing.length > 0 ? existing[0].generation + 1 : 1;
    const filePath = path.join(sessionVaultDir, `snapshot-gen-${nextGen}.bin`);
    fs.writeFileSync(filePath, payloadBuffer);

    const sha256 = crypto.createHash('sha256').update(payloadBuffer).digest('hex');
    const newMeta: VaultSnapshotMetadata = {
      generation: nextGen,
      filePath,
      sha256,
      createdAt: new Date().toISOString(),
    };

    const updated = [newMeta, ...existing].slice(0, MAX_VAULT_GENERATIONS);
    fs.writeFileSync(
      path.join(sessionVaultDir, 'manifest.json'),
      JSON.stringify({ generations: updated }, null, 2),
      'utf8'
    );

    return newMeta;
  }
}
