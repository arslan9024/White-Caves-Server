/**
 * chromiumLockHygiene.fp.ts — Pure FP Chromium lockfile & session-folder helpers.
 * AEG-042 (<350 lines) | AEG-046 (Pure FP — zero I/O)
 */

import { FLEET_MASTER_SESSION_ID } from './fleet.constants.js';

export const CHROMIUM_LOCK_FILES = [
  'SingletonLock',
  'SingletonSocket',
  'SingletonCookie',
  'DevToolsActivePort',
] as const;

export interface ChromiumLockCleanupResult {
  readonly ok: boolean;
  readonly sessionDir: string;
  readonly maskedSessionId: string;
  readonly removedLocks: readonly string[];
  readonly killedPids: readonly number[];
  readonly errors: readonly string[];
}

export function normalizeSessionFolderName(sessionId: string): string {
  const trimmed = String(sessionId ?? '').trim();
  if (!trimmed) return FLEET_MASTER_SESSION_ID;
  return trimmed.startsWith('session-') ? trimmed : `session-${trimmed}`;
}
