/**
 * sessionPersistence.constants.ts — Canonical constants for E.164 WhatsApp session persistence.
 * AEG-042 (<350 lines) | AEG-047 (Single Source of Truth Constants)
 */

export const AUTH_ROOT_DIR = '.linda-sessions' as const;
export const BACKUP_ROOT_DIR = '.linda-sessions-backups' as const;
export const RETIRED_SUBDIR = '.retired' as const;
export const SESSION_PREFIX = 'session-' as const;
export const SHUTDOWN_DRAIN_TIMEOUT_MS = 8_000 as const;
export const SNAPSHOT_HEARTBEAT_INTERVAL_MS = 30 * 60 * 1_000;

export const CHROMIUM_TRANSIENT_EXCLUDES = [
  'SingletonLock',
  'SingletonSocket',
  'SingletonCookie',
  'Lockfile',
  '*.tmp',
] as const;

export const EXPLICIT_LOGOUT_REASONS = [
  'LOGOUT',
  'UNPAIRED',
  'CONFLICT',
  'TOS_BLOCK',
] as const;

export const TRANSIENT_DISCONNECT_REASONS = [
  'RESTART',
  'TIMEOUT',
  'CRASH',
] as const;

export type ExplicitLogoutReason = (typeof EXPLICIT_LOGOUT_REASONS)[number];
