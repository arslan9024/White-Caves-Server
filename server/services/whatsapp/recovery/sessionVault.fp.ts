import path from 'node:path';
import { resolveCanonicalSessionId, type CanonicalSessionId } from './sessionIdCodec.fp.js';

export type SnapshotTier = 'latest' | 'previous' | 'golden';
export type RecoveryTier =
  | 'TIER_1_SOFT_RETRY'
  | 'TIER_2_RESTORE_LATEST'
  | 'TIER_3_RESTORE_GOLDEN'
  | 'QUARANTINED_NEEDS_QR';

export const VAULT_SCHEMA_VERSION = '6.0';
export const MIN_ARCHIVE_BYTES = 10 * 1024; // 10 KB minimum valid session tarball

export const CACHE_EXCLUDE_DIRS: readonly string[] = [
  'Cache',
  'Code Cache',
  'GPUCache',
  'DawnCache',
  'GrShaderCache',
  'ShaderCache',
  'Crashpad',
  'Service Worker/CacheStorage',
  'Sessions_Encrypted',
  'Sessions',
  'LOCK',
  'SingletonLock',
  'SingletonSocket',
  'SingletonCookie',
  'CrashpadMetrics-active.pma',
  'BrowserMetrics',
];

export interface VaultPaths {
  sessionVaultDir: string;
  goldenTar: string;
  previousTar: string;
  latestTar: string;
  manifestJson: string;
  quarantineDir: string;
}

export interface SnapshotMeta {
  tier: SnapshotTier;
  sha256: string;
  byteSize: number;
  createdAt: string;
  schemaVersion: string;
}

export interface VaultManifest {
  sessionId: string;
  schemaVersion: string;
  golden?: SnapshotMeta;
  previous?: SnapshotMeta;
  latest?: SnapshotMeta;
}

const VALID_SESSION_ID_RE =
  /^(session-master|session-[0-9]{7,15}|(?:session-)?sim-(?:0|[1-9]\d*))$/;

/**
 * Validates sessionId (`session-master`, `session-<digits>`, `sim-0..N`, `session-sim-0..N`)
 * while rejecting `session-session-*` double-prefixing and path traversal attacks.
 */
export function validateSessionId(sessionId: string): boolean {
  if (typeof sessionId !== 'string' || /^session-session-/i.test(sessionId.trim())) {
    return false;
  }
  return VALID_SESSION_ID_RE.test(sessionId);
}

/**
 * Masks phone digits in sessionId for AEG-043-P compliant logging.
 * Example: session-971505760056 -> session-97150***0056
 */
export function maskSessionId(sessionId: string): string {
  const match = /^session-([0-9]{5})[0-9]+([0-9]{4})$/.exec(sessionId);
  if (match) {
    return `session-${match[1]}***${match[2]}`;
  }
  return sessionId;
}

/**
 * Builds canonical vault and quarantine paths for a given sessionId.
 */
export function buildVaultPaths(
  vaultRoot: string,
  quarantineRoot: string,
  sessionId: CanonicalSessionId | string,
): VaultPaths {
  if (!sessionId || sessionId === 'session-') {
    throw new Error(`Invalid sessionId format: ${sessionId}`);
  }
  const canonicalId = resolveCanonicalSessionId(sessionId);
  const sessionVaultDir = path.join(vaultRoot, canonicalId);
  return {
    sessionVaultDir,
    goldenTar: path.join(sessionVaultDir, 'golden.tar.gz'),
    previousTar: path.join(sessionVaultDir, 'previous.tar.gz'),
    latestTar: path.join(sessionVaultDir, 'latest.tar.gz'),
    manifestJson: path.join(sessionVaultDir, 'vault.manifest.json'),
    quarantineDir: path.join(quarantineRoot, `${canonicalId}-${Date.now()}`),
  };
}

/**
 * Constant-time-style checksum comparison for SHA-256 hex strings.
 */
export function verifyChecksum(computed: string, expected: string): boolean {
  if (!computed || !expected || computed.length !== expected.length) {
    return false;
  }
  return computed.toLowerCase() === expected.toLowerCase();
}

/**
 * Pure 4-tier recovery state transition.
 * Explicit LOGOUT bypasses snapshot restore and goes straight to QUARANTINED_NEEDS_QR.
 */
export function computeNextRecoveryTier(
  current: RecoveryTier,
  isExplicitLogout: boolean
): RecoveryTier {
  if (isExplicitLogout) {
    return 'QUARANTINED_NEEDS_QR';
  }
  switch (current) {
    case 'TIER_1_SOFT_RETRY':
      return 'TIER_2_RESTORE_LATEST';
    case 'TIER_2_RESTORE_LATEST':
      return 'TIER_3_RESTORE_GOLDEN';
    case 'TIER_3_RESTORE_GOLDEN':
    case 'QUARANTINED_NEEDS_QR':
      return 'QUARANTINED_NEEDS_QR';
  }
}
