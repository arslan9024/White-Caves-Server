/**
 * sessionRecovery.constants.ts — Single-source-of-truth constants for WhatsApp
 * session recovery lockfile lists, required Chromium subdirs, stagger & backoff math.
 * AEG-042 (<350 lines) | AEG-046 (Zero hardcoded constants in *.fp.ts)
 */

import path from 'node:path';

export const RECOVERY_LOCK_FILENAMES = [
  'SingletonLock',
  'SingletonSocket',
  'SingletonCookie',
  'LOCK',
] as const;

export const REQUIRED_SESSION_SUBDIRS = [
  path.join('Default', 'Local Storage'),
  path.join('Default', 'IndexedDB'),
] as const;

export const DEFAULT_STAGGER_DELAY_MS = 12_000;
export const DEFAULT_BACKOFF_BASE_MS = 5_000;
export const DEFAULT_BACKOFF_MAX_MS = 300_000;
export const DEFAULT_JITTER_RATIO = 0.25;
