// server/services/whatsapp/sessionVault.service.ts (< 350 lines | AEG-042 & AEG-046)
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { selectBestVaultSnapshot, type VaultMeta } from './fleetResilience.fp';
import { SessionTeardownService } from './sessionTeardown.service';

export class SessionVaultService {
  constructor(
    private readonly authBaseDir = '.wwebjs_auth',
    private readonly vaultBaseDir = '.wwebjs_vault',
    private readonly teardownService = new SessionTeardownService(authBaseDir)
  ) {}

  public snapshot(simId: string): VaultMeta | null {
    const srcDir = join(this.authBaseDir, `session-${simId}`);
    if (!existsSync(srcDir)) return null;

    const simVaultDir = join(this.vaultBaseDir, simId);
    mkdirSync(simVaultDir, { recursive: true });

    // Rotate gen-2 -> gen-3, gen-1 -> gen-2
    this.rotateGen(simVaultDir, 2, 3);
    this.rotateGen(simVaultDir, 1, 2);

    const gen1Dir = join(simVaultDir, 'gen-1');
    cpSync(srcDir, gen1Dir, { recursive: true, force: true });

    const checksum = this.computeDirChecksum(gen1Dir);
    const meta: VaultMeta = {
      generation: 1,
      archivePath: gen1Dir,
      checksum,
      expectedChecksum: checksum,
      sizeBytes: this.computeDirSize(gen1Dir),
      createdAtIso: new Date().toISOString(),
    };
    writeFileSync(join(gen1Dir, 'vault.meta.json'), JSON.stringify(meta, null, 2));
    return meta;
  }

  public async restoreIfNeeded(simId: string): Promise<boolean> {
    const sessionDir = join(this.authBaseDir, `session-${simId}`);
    if (existsSync(sessionDir) && this.computeDirSize(sessionDir) > 0) {
      await this.teardownService.teardown(simId);
      return true;
    }

    const snapshots = this.listSnapshots(simId);
    const best = selectBestVaultSnapshot(snapshots);
    if (!best || !existsSync(best.archivePath)) return false;

    await this.teardownService.teardown(simId);
    mkdirSync(sessionDir, { recursive: true });
    cpSync(best.archivePath, sessionDir, { recursive: true, force: true });
    return true;
  }

  public listSnapshots(simId: string): VaultMeta[] {
    const simVaultDir = join(this.vaultBaseDir, simId);
    const results: VaultMeta[] = [];
    for (const gen of [1, 2, 3] as const) {
      const genDir = join(simVaultDir, `gen-${gen}`);
      const metaPath = join(genDir, 'vault.meta.json');
      if (!existsSync(metaPath)) continue;
      try {
        const parsed = JSON.parse(readFileSync(metaPath, 'utf-8')) as VaultMeta;
        results.push({
          ...parsed,
          generation: gen,
          checksum: this.computeDirChecksum(genDir),
        });
      } catch {
        // Corrupted metadata skipped
      }
    }
    return results;
  }

  private rotateGen(simVaultDir: string, from: 1 | 2, to: 2 | 3): void {
    const src = join(simVaultDir, `gen-${from}`);
    const dst = join(simVaultDir, `gen-${to}`);
    if (existsSync(src)) {
      cpSync(src, dst, { recursive: true, force: true });
    }
  }

  private computeDirSize(dir: string): number {
    if (!existsSync(dir)) return 0;
    let total = 0;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === 'vault.meta.json') continue;
      const full = join(dir, entry.name);
      total += entry.isDirectory() ? this.computeDirSize(full) : statSync(full).size;
    }
    return total;
  }

  private computeDirChecksum(dir: string): string {
    const hash = createHash('sha256');
    if (!existsSync(dir)) return '';
    for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (entry.name === 'vault.meta.json') continue;
      const full = join(dir, entry.name);
      hash.update(entry.name);
      if (entry.isDirectory()) {
        hash.update(this.computeDirChecksum(full));
      } else {
        hash.update(readFileSync(full));
      }
    }
    return hash.digest('hex');
  }
}
