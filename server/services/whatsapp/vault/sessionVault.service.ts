import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createLogger } from '../../../utils/logger.js';
import { fleetRolePolicyService } from '../fleet/fleetRolePolicy.service.js';
import {
  buildSnapshotSidecarMeta,
  buildTarExcludeArgs,
  computeFsRetryDelayMs,
  hasNonEmptyWaWebAuth,
  isTarListingValid,
  isTransientFsLockError,
  maskE164Digits,
  type SnapshotSidecarMeta,
  verifySha256Digest,
  type WaWebAuthProbe,
} from './sessionVaultArchive.fp.js';

const execFileAsync = promisify(execFile);
const log = createLogger('SessionVault');

export interface AtomicSnapshotInput {
  phoneDigits: string;
  activeDir: string;
  archivePath: string;
  e164Digits?: string | null;
  waVersion?: string;
}

export interface AtomicSnapshotResult {
  archivePath: string;
  sha256Path: string;
  metaPath: string;
  sha256: string;
  meta: SnapshotSidecarMeta;
}

/**
 * Unified atomic SessionVault service for FleetBootOrchestrator & FleetAutoHealWatchdog.
 * Handles .tar.gz + .sha256 + .meta.json creation, staging-dir restore, and Windows EPERM/EBUSY retries.
 */
export class UnifiedSessionVaultService {
  private async computeFileSha256(filePath: string): Promise<string> {
    return new Promise((resolve, reject) => {
      const hash = crypto.createHash('sha256');
      const stream = fs.createReadStream(filePath);
      stream.on('data', (chunk) => hash.update(chunk));
      stream.on('end', () => resolve(hash.digest('hex')));
      stream.on('error', reject);
    });
  }

  private getDirSizeBytes(dirPath: string): number {
    if (!fs.existsSync(dirPath)) return 0;
    let total = 0;
    for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
      const full = path.join(dirPath, entry.name);
      if (entry.isDirectory()) {
        total += this.getDirSizeBytes(full);
      } else if (entry.isFile()) {
        total += fs.statSync(full).size;
      }
    }
    return total;
  }

  public probeLiveWaWebAuth(activeDir: string): WaWebAuthProbe {
    const defaultDir = path.join(activeDir, 'Default');
    const hasDefaultProfile = fs.existsSync(defaultDir);
    const indexedDbBytes = this.getDirSizeBytes(path.join(defaultDir, 'IndexedDB'));
    const cookiesFile = path.join(defaultDir, 'Cookies');
    const cookieBytes = fs.existsSync(cookiesFile) ? fs.statSync(cookiesFile).size : 0;
    return { indexedDbBytes, cookieBytes, hasDefaultProfile };
  }

  public async removeDirWithRetry(targetDir: string, maxAttempts = 5): Promise<void> {
    if (!fs.existsSync(targetDir)) return;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      try {
        await fs.promises.rm(targetDir, { recursive: true, force: true });
        return;
      } catch (err) {
        if (!isTransientFsLockError(err) || attempt === maxAttempts - 1) {
          throw err;
        }
        const delayMs = computeFsRetryDelayMs(attempt);
        log.warn(`Transient fs.rm error on ${path.basename(targetDir)}, retrying in ${delayMs}ms`);
        await new Promise((r) => setTimeout(r, delayMs));
      }
    }
  }

  public async createAtomicSnapshot(input: AtomicSnapshotInput): Promise<AtomicSnapshotResult> {
    const probe = this.probeLiveWaWebAuth(input.activeDir);
    if (!hasNonEmptyWaWebAuth(probe)) {
      throw new Error(
        `Refusing to overwrite snapshot for ${maskE164Digits(input.e164Digits)}: empty WAWeb IndexedDB/Cookies`
      );
    }

    fs.mkdirSync(path.dirname(input.archivePath), { recursive: true });
    const tmpArchive = `${input.archivePath}.tmp`;
    const excludeArgs = buildTarExcludeArgs();

    await execFileAsync('tar', [...excludeArgs, '-czf', tmpArchive, '-C', input.activeDir, '.']);
    await fs.promises.rename(tmpArchive, input.archivePath);

    const sha256 = await this.computeFileSha256(input.archivePath);
    const sha256Path = `${input.archivePath}.sha256`;
    await fs.promises.writeFile(sha256Path, `${sha256}\n`, 'utf-8');

    const meta = buildSnapshotSidecarMeta({
      phoneDigits: input.phoneDigits,
      e164Digits: input.e164Digits ?? input.phoneDigits,
      waVersion: input.waVersion,
      sha256,
    });
    const metaPath = `${input.archivePath}.meta.json`;
    await fs.promises.writeFile(metaPath, JSON.stringify(meta, null, 2), 'utf-8');

    try {
      await fleetRolePolicyService.updateSnapshotDigest(input.phoneDigits, sha256);
    } catch (err) {
      log.error(
        `[${maskE164Digits(input.e164Digits ?? input.phoneDigits)}] updateSnapshotDigest failed: ${err instanceof Error ? err.message : String(err)}`
      );
    }

    log.info(`Created atomic snapshot (${maskE164Digits(input.e164Digits ?? input.phoneDigits)})`);
    return { archivePath: input.archivePath, sha256Path, metaPath, sha256, meta };
  }

  public async restoreAtomicSnapshot(archivePath: string, activeDir: string): Promise<boolean> {
    if (!fs.existsSync(archivePath)) return false;

    const sha256Path = `${archivePath}.sha256`;
    if (fs.existsSync(sha256Path)) {
      const expected = (await fs.promises.readFile(sha256Path, 'utf-8')).trim();
      const actual = await this.computeFileSha256(archivePath);
      if (!verifySha256Digest(expected, actual)) {
        log.error(`SHA-256 mismatch for ${path.basename(archivePath)}; aborting restore`);
        return false;
      }
    }

    const { stdout } = await execFileAsync('tar', ['-tzf', archivePath]);
    if (!isTarListingValid(stdout)) {
      log.error(`Archive listing empty or unreadable for ${path.basename(archivePath)}`);
      return false;
    }

    const stagingDir = `${activeDir}.staging-${Date.now()}`;
    fs.mkdirSync(stagingDir, { recursive: true });
    try {
      await execFileAsync('tar', ['-xzf', archivePath, '-C', stagingDir]);
      await this.removeDirWithRetry(activeDir);
      await fs.promises.rename(stagingDir, activeDir);
      log.info(`Atomically restored ${path.basename(archivePath)} into ${path.basename(activeDir)}`);
      return true;
    } catch (err) {
      await this.removeDirWithRetry(stagingDir).catch(() => undefined);
      throw err;
    }
  }
}

export const unifiedSessionVaultService = new UnifiedSessionVaultService();
