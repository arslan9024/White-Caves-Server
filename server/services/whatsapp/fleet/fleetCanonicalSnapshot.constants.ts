/**
 * fleetCanonicalSnapshot.constants.ts — Single-source-of-truth constants for
 * canonical SIM tar.gz snapshots and Chromium lockfile exclusions.
 * AEG-042 (<350 lines) | AEG-046 (Zero hardcoded constants in *.fp.ts)
 */

export const SNAPSHOT_LOCK_NAMES = [
  'SingletonLock',
  'SingletonCookie',
  'SingletonSocket',
  'DevToolsActivePort',
  'LOCK',
] as const;

export const TAR_EXCLUDE_ARGS = [
  '--exclude=Singleton*',
  '--exclude=LOCK',
  '--exclude=Cache',
  '--exclude=Code Cache',
  '--exclude=GPUCache',
] as const;
