import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { cleanStaleSessionLocks } from '../sessionLockCleaner.service.js';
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
    const fd = fs.openSync(tmpPath, 'w');
    try {
      fs.writeSync(fd, JSON.stringify(manifest, null, 2), 0, 'utf-8');
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    fs.renameSync(tmpPath, manifestPath);
  }

  private readonly consecutiveFailures = new Map<string, number>();

  private assertValidSessionId(sessionId: string): void {
    if (!/^[a-zA-Z0-9_*-]+$/.test(sessionId)) {
      throw new Error(`Invalid sessionId format: ${maskSessionId(sessionId)}`);
    }
  }

  public async createSnapshot(
    sessionId: string,
    activeDir: string,
    tier: 'latest' | 'golden' = 'latest',
    forceGolden = false
  ): Promise<SnapshotMeta> {
    this.assertValidSessionId(sessionId);
    if (tier === 'golden' && !forceGolden) {
      const paths = buildVaultPaths(this.vaultRoot, this.quarantineRoot, sessionId);
      const manifest = this.readManifest(paths.manifestJson, sessionId);
      if (fs.existsSync(paths.goldenTar) && manifest.golden) {
        return manifest.golden;
      }
    }
    try {
      const meta = await this.createSnapshotInternal(sessionId, activeDir, tier);
      this.consecutiveFailures.set(sessionId, 0);
      return meta;
    } catch (err) {
      const failures = (this.consecutiveFailures.get(sessionId) ?? 0) + 1;
      this.consecutiveFailures.set(sessionId, failures);
      if (failures >= 3) {
        log.error(`[${maskSessionId(sessionId)}] Snapshot failed ${failures} consecutive times`);
      }
      throw err;
    }
  }

  private async createSnapshotInternal(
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

    const lockExcludes = ['lockfile', 'Singleton*', 'LOCK'];
    const excludeArgs = [...CACHE_EXCLUDE_DIRS, ...lockExcludes].flatMap((dir) => ['--exclude', dir]);
    // Windows bsdtar does not support GNU tar's --ignore-failed-read flag.
    const ignoreFailedReadArgs = process.platform === 'win32' ? [] : ['--ignore-failed-read', '--warning=no-file-changed'];
    try {
      await execFileAsync('tar', ['-czf', tmpTar, ...ignoreFailedReadArgs, ...excludeArgs, '-C', activeDir, '.'], {
        timeout: 30_000,
      });
    } catch (tarErr) {
      // Tolerate bsdtar non-zero exit when ephemeral lockfiles vanish mid-archive if a valid archive was produced
      const msg = tarErr instanceof Error ? tarErr.message : String(tarErr);
      const hasValidTmp = fs.existsSync(tmpTar) && fs.statSync(tmpTar).size >= MIN_ARCHIVE_BYTES;
      if (!hasValidTmp || !/lockfile|Singleton|file changed|Cannot stat/i.test(msg)) {
        throw tarErr;
      }
      log.warn(`[${maskSessionId(sessionId)}] Snapshot completed with ephemeral lockfile warning`);
    }

    const stat = fs.statSync(tmpTar);
    if (stat.size < MIN_ARCHIVE_BYTES) {
      fs.unlinkSync(tmpTar);
      throw new Error(`Snapshot too small (${stat.size} bytes) for ${maskSessionId(sessionId)}`);
    }

    const sha256 = await this.computeFileSha256(tmpTar);
    const manifest = this.readManifest(paths.manifestJson, sessionId);

    if (tier === 'latest' && fs.existsSync(paths.latestTar)) {
      if (manifest.latest && stat.size < manifest.latest.byteSize * 0.5) {
        log.warn(`[${maskSessionId(sessionId)}] Snapshot size anomaly: ${stat.size}B (<50% of previous ${manifest.latest.byteSize}B)`);
      }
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
    if (fs.existsSync(paths.sessionVaultDir)) {
      for (const entry of fs.readdirSync(paths.sessionVaultDir)) {
        if (entry.endsWith('.tar.gz.tmp')) {
          try {
            fs.rmSync(path.join(paths.sessionVaultDir, entry), { force: true });
          } catch {
            // ignore locked temp file
          }
        }
      }
    }
    const manifest = this.readManifest(paths.manifestJson, sessionId);
    return {
      ...manifest,
      hasGolden: fs.existsSync(paths.goldenTar),
      hasLatest: fs.existsSync(paths.latestTar),
      hasPrevious: fs.existsSync(paths.previousTar),
    };
  }

  public pruneQuarantine(maxAgeDays = 14): number {
    if (!fs.existsSync(this.quarantineRoot)) return 0;
    const cutoffMs = Date.now() - maxAgeDays * 24 * 60 * 60 * 1000;
    let pruned = 0;
    for (const entry of fs.readdirSync(this.quarantineRoot, { withFileTypes: true })) {
      const fullPath = path.join(this.quarantineRoot, entry.name);
      const stat = fs.statSync(fullPath);
      if (stat.mtimeMs < cutoffMs) {
        fs.rmSync(fullPath, { recursive: true, force: true });
        pruned++;
      }
    }
    return pruned;
  }

  public sweepStaleTmpFiles(): number {
    if (!fs.existsSync(this.vaultRoot)) return 0;
    let swept = 0;
    for (const dir of fs.readdirSync(this.vaultRoot, { withFileTypes: true })) {
      if (!dir.isDirectory()) continue;
      const subDir = path.join(this.vaultRoot, dir.name);
      for (const file of fs.readdirSync(subDir)) {
        if (file.endsWith('.tmp')) {
          fs.rmSync(path.join(subDir, file), { force: true });
          swept++;
        }
      }
    }
    return swept;
  }

  public async verifySnapshot(sessionId: string, tier: SnapshotTier = 'latest'): Promise<{ ok: boolean; sha256: string }> {
    this.assertValidSessionId(sessionId);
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
      return { ok: false, sha256: actualSha };
    }
    await execFileAsync('tar', ['-tzf', tarPath], { timeout: 15_000 });
    return { ok: true, sha256: actualSha };
  }
}

export const sessionVaultService = new SessionVaultService();
