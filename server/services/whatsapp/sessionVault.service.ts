/**
 * sessionVault.service.ts — Self-healing E.164 WhatsApp session backup & restore vault.
 * AEG-042 (<350 lines) | AEG-043-P (Masked Identifiers) | AEG-046 (OOP Service)
 */

import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import {
  AUTH_ROOT_DIR,
  BACKUP_ROOT_DIR,
  CHROMIUM_TRANSIENT_EXCLUDES,
  SESSION_PREFIX,
} from './sessionPersistence.constants.js';
import {
  maskPhoneAeg043p,
  normalizeE164Digits,
  resolveCanonicalSessionId,
  resolveSessionPaths,
} from './sessionPathCodec.fp.js';
import { FLEET_MASTER_PHONE_DIGITS, FLEET_MASTER_SESSION_ID } from './fleet.constants.js';

function resolveMasterAliasOrPhone(raw: string): string {
  const trimmed = String(raw ?? '').trim().toLowerCase();
  if (trimmed === 'master' || trimmed === FLEET_MASTER_SESSION_ID) {
    return FLEET_MASTER_PHONE_DIGITS;
  }
  return raw;
}

const execFileAsync = promisify(execFile);

export interface AccountAliasConfig {
  id?: string;
  phoneNumber: string;
  sessionId?: string;
  legacySessionIds?: readonly string[];
}

export interface SnapshotResult {
  ok: boolean;
  e164Digits: string;
  maskedPhone: string;
  archivePath: string;
  checksumPath: string;
  sha256?: string;
  error?: string;
}

export interface RestoreResult {
  ok: boolean;
  restored: boolean;
  e164Digits: string;
  maskedPhone: string;
  activeDir: string;
  reason: string;
}

export interface MigrationResult {
  migratedCount: number;
  updatedFiles: string[];
}

export class SessionVaultService {
  constructor(private readonly baseDir: string = process.cwd()) {}

  private async computeSha256(filePath: string): Promise<string> {
    const buf = await fs.readFile(filePath);
    return crypto.createHash('sha256').update(buf).digest('hex');
  }

  private async exists(targetPath: string): Promise<boolean> {
    try {
      await fs.access(targetPath);
      return true;
    } catch {
      return false;
    }
  }

  private async stripStaleLockfiles(dirPath: string): Promise<void> {
    const lockNames = ['SingletonLock', 'SingletonSocket', 'SingletonCookie', 'Lockfile'];
    await Promise.all(
      lockNames.map(async (name) => {
        await fs.rm(path.join(dirPath, name), { force: true }).catch(() => undefined);
      }),
    );
  }

  /**
   * Migrates legacy slot folders (e.g. `session-master`, `master.tar.gz`) to canonical
   * `session-<e164>` / `<e164>.tar.gz` and synchronizes device-status & whatsapp-accounts JSONs.
   */
  async migrateLegacyAliasSessions(
    accountConfigs: readonly AccountAliasConfig[],
  ): Promise<MigrationResult> {
    let migratedCount = 0;
    const updatedFiles: string[] = [];
    const authRoot = path.join(this.baseDir, AUTH_ROOT_DIR);
    const backupRoot = path.join(this.baseDir, BACKUP_ROOT_DIR);

    for (const acc of accountConfigs) {
      let digits: string;
      try {
        digits = normalizeE164Digits(acc.phoneNumber);
      } catch {
        continue;
      }
      const canonicalSessionId = resolveCanonicalSessionId(digits);
      const paths = resolveSessionPaths(this.baseDir, digits);
      const aliases = new Set<string>(acc.legacySessionIds ?? []);
      if (acc.sessionId && acc.sessionId !== canonicalSessionId) {
        aliases.add(acc.sessionId);
      }

      const deviceStatusPath = path.join(this.baseDir, 'data', 'device-status', `${digits}.json`);
      if (await this.exists(deviceStatusPath)) {
        try {
          const raw = await fs.readFile(deviceStatusPath, 'utf8');
          const parsed = JSON.parse(raw) as Record<string, unknown>;
          if (typeof parsed['sessionId'] === 'string' && parsed['sessionId'] !== canonicalSessionId) {
            aliases.add(parsed['sessionId']);
            parsed['sessionId'] = canonicalSessionId;
            await fs.writeFile(deviceStatusPath, `${JSON.stringify(parsed, null, 2)}\n`, 'utf8');
            updatedFiles.push(deviceStatusPath);
          }
        } catch {
          // Ignore malformed device-status JSON
        }
      }

      for (const alias of aliases) {
        const legacyDir = path.join(authRoot, alias.startsWith(SESSION_PREFIX) ? alias : `${SESSION_PREFIX}${alias}`);
        if ((await this.exists(legacyDir)) && !(await this.exists(paths.activeDir))) {
          await fs.mkdir(authRoot, { recursive: true });
          await fs.rename(legacyDir, paths.activeDir);
          migratedCount++;
        }

        const bareAlias = alias.replace(/^session-/, '');
        const legacyArchive = path.join(backupRoot, `${bareAlias}.tar.gz`);
        const legacyChecksum = path.join(backupRoot, `${bareAlias}.tar.gz.sha256`);
        if ((await this.exists(legacyArchive)) && !(await this.exists(paths.backupArchive))) {
          await fs.mkdir(backupRoot, { recursive: true });
          await fs.rename(legacyArchive, paths.backupArchive);
          if (await this.exists(legacyChecksum)) {
            await fs.rename(legacyChecksum, paths.backupChecksum);
          }
          migratedCount++;
        }
      }
    }

    const accountsPath = path.join(this.baseDir, 'data', 'app', 'whatsapp-accounts.json');
    if (await this.exists(accountsPath)) {
      try {
        const raw = await fs.readFile(accountsPath, 'utf8');
        const parsed = JSON.parse(raw) as { accounts?: Array<Record<string, unknown>> };
        if (Array.isArray(parsed.accounts)) {
          let changed = false;
          for (const item of parsed.accounts) {
            if (typeof item['phoneNumber'] !== 'string') continue;
            try {
              const canonical = resolveCanonicalSessionId(item['phoneNumber']);
              if (item['sessionId'] !== canonical) {
                item['sessionId'] = canonical;
                changed = true;
              }
            } catch {
              // Skip non-E.164 placeholder entries
            }
          }
          if (changed) {
            await fs.writeFile(accountsPath, `${JSON.stringify(parsed, null, 2)}\n`, 'utf8');
            updatedFiles.push(accountsPath);
          }
        }
      } catch {
        // Ignore malformed accounts JSON
      }
    }

    return { migratedCount, updatedFiles };
  }

  /**
   * Creates an atomic `.tar.gz` + `.sha256` snapshot excluding transient Chromium lockfiles.
   */
  async createAtomicSnapshot(e164: string): Promise<SnapshotResult> {
    const paths = resolveSessionPaths(this.baseDir, resolveMasterAliasOrPhone(e164));
    const maskedPhone = maskPhoneAeg043p(paths.e164Digits);

    if (!(await this.exists(paths.activeDir))) {
      return {
        ok: false,
        e164Digits: paths.e164Digits,
        maskedPhone,
        archivePath: paths.backupArchive,
        checksumPath: paths.backupChecksum,
        error: 'ACTIVE_SESSION_DIR_MISSING',
      };
    }

    const backupDir = path.dirname(paths.backupArchive);
    await fs.mkdir(backupDir, { recursive: true });

    const tmpArchive = `${paths.backupArchive}.tmp`;
    const tmpChecksum = `${paths.backupChecksum}.tmp`;
    const excludeArgs = CHROMIUM_TRANSIENT_EXCLUDES.map((pattern) => `--exclude=${pattern}`);

    try {
      await execFileAsync('tar', [
        '-czf',
        tmpArchive,
        ...excludeArgs,
        '-C',
        path.dirname(paths.activeDir),
        path.basename(paths.activeDir),
      ]);

      const sha256 = await this.computeSha256(tmpArchive);
      await fs.writeFile(tmpChecksum, `${sha256}  ${path.basename(paths.backupArchive)}\n`, 'utf8');
      await fs.rename(tmpArchive, paths.backupArchive);
      await fs.rename(tmpChecksum, paths.backupChecksum);

      return {
        ok: true,
        e164Digits: paths.e164Digits,
        maskedPhone,
        archivePath: paths.backupArchive,
        checksumPath: paths.backupChecksum,
        sha256,
      };
    } catch (err) {
      await fs.rm(tmpArchive, { force: true }).catch(() => undefined);
      await fs.rm(tmpChecksum, { force: true }).catch(() => undefined);
      return {
        ok: false,
        e164Digits: paths.e164Digits,
        maskedPhone,
        archivePath: paths.backupArchive,
        checksumPath: paths.backupChecksum,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  /**
   * Verifies `.tar.gz` against `.sha256` and restores `.wwebjs_auth/session-<e164>`.
   */
  async restoreFromVaultIfValid(e164: string): Promise<RestoreResult> {
    const paths = resolveSessionPaths(this.baseDir, resolveMasterAliasOrPhone(e164));
    const maskedPhone = maskPhoneAeg043p(paths.e164Digits);

    if (!(await this.exists(paths.backupArchive)) || !(await this.exists(paths.backupChecksum))) {
      return {
        ok: false,
        restored: false,
        e164Digits: paths.e164Digits,
        maskedPhone,
        activeDir: paths.activeDir,
        reason: 'BACKUP_OR_CHECKSUM_MISSING',
      };
    }

    const expectedRaw = await fs.readFile(paths.backupChecksum, 'utf8');
    const expectedHash = expectedRaw.trim().split(/\s+/)[0]?.toLowerCase() ?? '';
    const actualHash = (await this.computeSha256(paths.backupArchive)).toLowerCase();

    if (!expectedHash || expectedHash !== actualHash) {
      return {
        ok: false,
        restored: false,
        e164Digits: paths.e164Digits,
        maskedPhone,
        activeDir: paths.activeDir,
        reason: 'SHA256_MISMATCH',
      };
    }

    await fs.rm(paths.activeDir, { recursive: true, force: true });
    await fs.mkdir(path.dirname(paths.activeDir), { recursive: true });
    await execFileAsync('tar', ['-xzf', paths.backupArchive, '-C', path.dirname(paths.activeDir)]);
    await this.stripStaleLockfiles(paths.activeDir);

    console.info(`[SessionVault] Restored canonical session for ${maskedPhone}`);
    return {
      ok: true,
      restored: true,
      e164Digits: paths.e164Digits,
      maskedPhone,
      activeDir: paths.activeDir,
      reason: 'RESTORED_FROM_VAULT',
    };
  }

  async hasValidBackup(e164: string): Promise<boolean> {
    try {
      const paths = resolveSessionPaths(this.baseDir, resolveMasterAliasOrPhone(e164));
      if (!(await this.exists(paths.backupArchive)) || !(await this.exists(paths.backupChecksum))) {
        return false;
      }
      const expectedRaw = await fs.readFile(paths.backupChecksum, 'utf8');
      const expectedHash = expectedRaw.trim().split(/\s+/)[0]?.toLowerCase() ?? '';
      const actualHash = (await this.computeSha256(paths.backupArchive)).toLowerCase();
      return Boolean(expectedHash && expectedHash === actualHash);
    } catch {
      return false;
    }
  }
}

export const sessionVaultService = new SessionVaultService();
