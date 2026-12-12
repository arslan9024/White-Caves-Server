import fs from 'node:fs';
import path from 'node:path';

export interface AuthBackupVerification {
  clientId: string;
  exists: boolean;
  backupDir: string;
  hasManifest: boolean;
  fileCount: number;
}

export function verifyAuthBackupSnapshot(
  clientId: string,
  backupsRoot = path.resolve(process.cwd(), '.wwebjs_auth_backups')
): AuthBackupVerification {
  const backupDir = path.join(backupsRoot, clientId);
  if (!fs.existsSync(backupDir)) {
    return { clientId, exists: false, backupDir, hasManifest: false, fileCount: 0 };
  }
  const entries = fs.readdirSync(backupDir);
  const hasManifest = entries.includes('backup-manifest.json');
  return {
    clientId,
    exists: entries.length > 0,
    backupDir,
    hasManifest,
    fileCount: entries.length,
  };
}
