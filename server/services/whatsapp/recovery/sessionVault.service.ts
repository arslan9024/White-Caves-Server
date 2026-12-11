import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { cleanStaleSessionLocks } from '../sessionLockCleaner.fp.js';
import { createLogger } from '../../../utils/logger.js';
import {
  buildVaultPaths,
  CACHE_EXCLUDE_DIRS,
  maskSessionId,
  MIN_ARCHIVE_BYTES,
  type SnapshotMeta,
  type SnapshotTier,
  VAULT_SCHEMA_VERSION,
  type VaultManifest,
  verifyChecksum,
} from './sessionVault.fp.js';

const execFileAsync = promisify(execFile);
const log = createLogger('SessionVaultService');

export class SessionVaultService {
  private readonly vaultRoot: string;
  private readonly quarantineRoot: string;

  constructor(
    vaultRoot = path.resolve(process.cwd(), '.linda-vault'),
    quarantineRoot = path.resolve(process.cwd(), '.linda-quarantine')
  ) {
    this.vaultRoot = vaultRoot;
    this.quarantineRoot = quarantineRoot;
  }

  private computeFileSha256(filePath: string): Promise<string> {
    return new Promise((resolve, reject) => {
      const hash = crypto.createHash('sha256');
      const stream = fs.createReadStream(filePath);
      stream.on('data', (chunk) => hash.update(chunk));
      stream.on('end', () => resolve(hash.digest('hex')));
      stream.on('error', reject);
    });
  }

  private readManifest(manifestPath: string, sessionId: string): VaultManifest {
    if (fs.existsSync(manifestPath)) {
      try {
        return JSON.parse(fs.readFileSync(manifestPath, 'utf-8')) as VaultManifest;
      } catch {
        // Corrupted manifest; start fresh
      }
    }
    return { sessionId, schemaVersion: VAULT_SCHEMA_VERSION };
  }

  private writeManifest(manifestPath: string, manifest: VaultManifest): void {
    const tmpPath = `${manifestPath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(manifest, null, 2), 'utf-8');
    fs.renameSync(tmpPath, manifestPath);
  }

  public async createSnapshot(
    sessionId: string,
    activeDir: string,
    tier: 'latest' | 'golden' = 'latest'
  ): Promise<SnapshotMeta> {
    const paths = buildVaultPaths(this.vaultRoot, this.quarantineRoot, sessionId);
    if (!fs.existsSync(activeDir)) {
      throw new Error(`Active session directory not found for ${maskSessionId(sessionId)}`);
    }

    fs.mkdirSync(paths.sessionVaultDir, { recursive: true });
    const targetTar = tier === 'golden' ? paths.goldenTar : paths.latestTar;
    const tmpTar = `${targetTar}.tmp`;

    const excludeArgs = CACHE_EXCLUDE_DIRS.flatMap((dir) => ['--exclude', dir]);
    await execFileAsync('tar', ['-czf', tmpTar, '--ignore-failed-read', ...excludeArgs, '-C', activeDir, '.'], {
      timeout: 30_000,
    });

    const stat = fs.statSync(tmpTar);
    if (stat.size < MIN_ARCHIVE_BYTES) {
      fs.unlinkSync(tmpTar);
      throw new Error(`Snapshot too small (${stat.size} bytes) for ${maskSessionId(sessionId)}`);
    }

    const sha256 = await this.computeFileSha256(tmpTar);
    const manifest = this.readManifest(paths.manifestJson, sessionId);

    if (tier === 'latest' && fs.existsSync(paths.latestTar)) {
      fs.renameSync(paths.latestTar, paths.previousTar);
      if (manifest.latest) {
        manifest.previous = { ...manifest.latest, tier: 'previous' };
      }
    }

    fs.renameSync(tmpTar, targetTar);
    const meta: SnapshotMeta = {
      tier,
      sha256,
      byteSize: stat.size,
      createdAt: new Date().toISOString(),
      schemaVersion: VAULT_SCHEMA_VERSION,
    };
    manifest[tier] = meta;
    manifest.schemaVersion = VAULT_SCHEMA_VERSION;
    this.writeManifest(paths.manifestJson, manifest);

    log.info(`[${maskSessionId(sessionId)}] Saved ${tier} snapshot (${Math.round(stat.size / 1024)} KB)`);
    return meta;
  }

  public async restoreSnapshot(
    sessionId: string,
    activeDir: string,
    tier: SnapshotTier = 'latest'
  ): Promise<{ restoredTier: SnapshotTier; sha256: string }> {
    const paths = buildVaultPaths(this.vaultRoot, this.quarantineRoot, sessionId);
    const tarMap: Record<SnapshotTier, string> = {
      latest: paths.latestTar,
      previous: paths.previousTar,
      golden: paths.goldenTar,
    };
    const tarPath = tarMap[tier];
    if (!fs.existsSync(tarPath)) {
      throw new Error(`No ${tier} snapshot found for ${maskSessionId(sessionId)}`);
    }

    const manifest = this.readManifest(paths.manifestJson, sessionId);
    const expectedMeta = manifest[tier];
    const actualSha = await this.computeFileSha256(tarPath);
    if (expectedMeta && !verifyChecksum(actualSha, expectedMeta.sha256)) {
      throw new Error(`Checksum mismatch on ${tier} snapshot for ${maskSessionId(sessionId)}`);
    }

    if (fs.existsSync(activeDir)) {
      fs.mkdirSync(this.quarantineRoot, { recursive: true });
      fs.rmSync(activeDir, { recursive: true, force: true });
    }
    fs.mkdirSync(activeDir, { recursive: true });

    await execFileAsync('tar', ['-xzf', tarPath, '-C', activeDir], { timeout: 30_000 });
    cleanStaleSessionLocks(activeDir);

    log.info(`[${maskSessionId(sessionId)}] Restored ${tier} snapshot and scrubbed locks`);
    return { restoredTier: tier, sha256: actualSha };
  }

  public getVaultStatus(sessionId: string): VaultManifest & { hasGolden: boolean; hasLatest: boolean; hasPrevious: boolean } {
    const paths = buildVaultPaths(this.vaultRoot, this.quarantineRoot, sessionId);
    const manifest = this.readManifest(paths.manifestJson, sessionId);
    return {
      ...manifest,
      hasGolden: fs.existsSync(paths.goldenTar),
      hasLatest: fs.existsSync(paths.latestTar),
      hasPrevious: fs.existsSync(paths.previousTar),
    };
  }
}

export const sessionVaultService = new SessionVaultService();
