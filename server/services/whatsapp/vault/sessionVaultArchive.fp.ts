/**
 * Pure FP helpers for WhatsApp Session Vault archive filtering,
 * SHA-256 verification, WAWeb auth state validation, and .meta.json sidecars.
 * AEG-042 (<350 lines) | AEG-046 (Pure FP) | AEG-043-P (E.164 Masking)
 */

export const VAULT_SIDECAR_SCHEMA_VERSION = '6.0';

export const VAULT_TAR_EXCLUDES: readonly string[] = [
  'SingletonLock',
  'SingletonSocket',
  'SingletonCookie',
  'Lockfile',
  'LOCK',
  'DevToolsActivePort',
  'GPUCache',
  'Code Cache',
  'Crashpad/pending',
  'Crashpad',
  'Cache',
  'DawnCache',
  'GrShaderCache',
  'ShaderCache',
  'Service Worker/CacheStorage',
  'BrowserMetrics',
  'CrashpadMetrics-active.pma',
];

export interface SnapshotSidecarMeta {
  readonly schemaVersion: string;
  readonly phoneDigits: string;
  readonly maskedE164: string;
  readonly waVersion: string;
  readonly createdAt: string;
  readonly sha256?: string;
}

export interface WaWebAuthProbe {
  readonly indexedDbBytes: number;
  readonly cookieBytes: number;
  readonly hasDefaultProfile: boolean;
}

/**
 * Masks phone digits in E.164 or raw digit strings for AEG-043-P compliance.
 * Example: "+971505760056" -> "***0056", "971505766136" -> "***6136"
 */
export function maskE164Digits(rawPhone: string | null | undefined): string {
  if (!rawPhone) return '***unknown';
  const digits = rawPhone.replace(/\D/g, '');
  if (digits.length <= 4) return '***';
  return `***${digits.slice(-4)}`;
}

/**
 * Builds `--exclude=<pattern>` arguments for tar snapshot creation.
 */
export function buildTarExcludeArgs(
  excludes: readonly string[] = VAULT_TAR_EXCLUDES
): string[] {
  return excludes.map((entry) => `--exclude=${entry}`);
}

/**
 * Verifies that two SHA-256 hex digests match (case-insensitive, non-empty).
 */
export function verifySha256Digest(expected: string, actual: string): boolean {
  const normExpected = expected.trim().toLowerCase();
  const normActual = actual.trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(normExpected) || !/^[a-f0-9]{64}$/.test(normActual)) {
    return false;
  }
  return normExpected === normActual;
}

/**
 * Validates that a live WAWeb session directory has non-empty IndexedDB or cookies
 * before overwriting a rotating snapshot.
 */
export function hasNonEmptyWaWebAuth(probe: WaWebAuthProbe): boolean {
  if (!probe.hasDefaultProfile) return false;
  return probe.indexedDbBytes > 0 || probe.cookieBytes > 0;
}

/**
 * Validates `tar -tzf` stdout listing to ensure the archive is readable and non-empty.
 */
export function isTarListingValid(stdout: string): boolean {
  const lines = stdout
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  return lines.length > 0;
}

/**
 * Builds the `.meta.json` sidecar payload with masked E.164 digits.
 */
export function buildSnapshotSidecarMeta(input: {
  phoneDigits: string;
  e164Digits?: string | null;
  waVersion?: string;
  createdAt?: string;
  sha256?: string;
}): SnapshotSidecarMeta {
  return {
    schemaVersion: VAULT_SIDECAR_SCHEMA_VERSION,
    phoneDigits: input.phoneDigits,
    maskedE164: maskE164Digits(input.e164Digits ?? input.phoneDigits),
    waVersion: input.waVersion ?? 'unknown',
    createdAt: input.createdAt ?? '',
    ...(input.sha256 ? { sha256: input.sha256 } : {}),
  };
}

/**
 * Computes bounded exponential backoff delay (ms) for Windows EPERM/EBUSY retries.
 */
export function computeFsRetryDelayMs(attempt: number, baseMs = 120, maxMs = 2000): number {
  const exp = Math.min(maxMs, baseMs * Math.pow(2, Math.max(0, attempt)));
  return Math.round(exp);
}

/**
 * Returns true if an fs error code is a transient Windows handle lock error.
 */
export function isTransientFsLockError(err: unknown): boolean {
  const code = (err as NodeJS.ErrnoException | null)?.code;
  return code === 'EPERM' || code === 'EBUSY' || code === 'ENOTEMPTY';
}
