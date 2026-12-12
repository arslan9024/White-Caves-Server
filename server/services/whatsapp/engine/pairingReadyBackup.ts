import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export interface AuthBackupFileEntry {
  relativePath: string;
  sizeBytes: number;
  sha256: string;
}

export interface AuthBackupManifest {
  clientId: string;
  createdAt: string;
  sourceDir: string;
  fileCount: number;
  overallSha256: string;
  files: AuthBackupFileEntry[];
}

function hashFileSha256(filePath: string): string {
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(filePath));
  return hash.digest('hex');
}

function collectFilesRecursive(dir: string, baseDir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'Cache' || entry.name === 'Code Cache' || entry.name === 'GPUCache') {
      continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectFilesRecursive(full, baseDir, out);
    } else if (entry.isFile()) {
      out.push(path.relative(baseDir, full).replace(/\\/g, '/'));
    }
  }
  return out.sort();
}

/**
 * Persists a checksum-verified snapshot of the LocalAuth session directory
 * into `.wwebjs_auth_backups/<clientId>/` upon READY confirmation.
 */
export function persistAuthBackupSnapshot(
  clientId: string,
  sessionPath: string,
  backupsRoot = path.resolve(process.cwd(), '.wwebjs_auth_backups')
): AuthBackupManifest | null {
  const safeId = clientId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const candidateSessionDir = path.join(sessionPath, `session-${safeId}`);
  const sourceDir = fs.existsSync(candidateSessionDir) ? candidateSessionDir : sessionPath;
  if (!fs.existsSync(sourceDir)) return null;

  const targetDir = path.join(backupsRoot, safeId);
  fs.mkdirSync(targetDir, { recursive: true });

  const relFiles = collectFilesRecursive(sourceDir, sourceDir);
  const files: AuthBackupFileEntry[] = [];
  const overallHash = crypto.createHash('sha256');

  for (const rel of relFiles) {
    const srcFile = path.join(sourceDir, rel);
    const dstFile = path.join(targetDir, 'session', rel);
    fs.mkdirSync(path.dirname(dstFile), { recursive: true });
    fs.copyFileSync(srcFile, dstFile);
    const sha256 = hashFileSha256(dstFile);
    const sizeBytes = fs.statSync(dstFile).size;
    files.push({ relativePath: rel, sizeBytes, sha256 });
    overallHash.update(`${rel}:${sha256}\n`);
  }

  const manifest: AuthBackupManifest = {
    clientId: safeId,
    createdAt: new Date().toISOString(),
    sourceDir,
    fileCount: files.length,
    overallSha256: overallHash.digest('hex'),
    files,
  };

  const manifestPath = path.join(targetDir, 'manifest.json');
  const tmpPath = `${manifestPath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(manifest, null, 2), 'utf-8');
  fs.renameSync(tmpPath, manifestPath);
  return manifest;
}

export function verifyAuthBackupSnapshot(
  clientId: string,
  backupsRoot = path.resolve(process.cwd(), '.wwebjs_auth_backups')
): { valid: boolean; manifest: AuthBackupManifest | null; reason?: string } {
  const safeId = clientId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const targetDir = path.join(backupsRoot, safeId);
  const manifestPath = path.join(targetDir, 'manifest.json');
  if (!fs.existsSync(manifestPath)) {
    return { valid: false, manifest: null, reason: 'manifest.json missing' };
  }

  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf-8')) as AuthBackupManifest;
  const overallHash = crypto.createHash('sha256');

  for (const entry of manifest.files) {
    const filePath = path.join(targetDir, 'session', entry.relativePath);
    if (!fs.existsSync(filePath)) {
      return { valid: false, manifest, reason: `Missing backup file: ${entry.relativePath}` };
    }
    const actualSha = hashFileSha256(filePath);
    if (actualSha !== entry.sha256) {
      return { valid: false, manifest, reason: `Checksum mismatch: ${entry.relativePath}` };
    }
    overallHash.update(`${entry.relativePath}:${actualSha}\n`);
  }

  if (overallHash.digest('hex') !== manifest.overallSha256) {
    return { valid: false, manifest, reason: 'Overall manifest checksum mismatch' };
  }

  return { valid: true, manifest };
}
