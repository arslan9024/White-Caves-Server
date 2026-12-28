/**
 * @file chromiumLockHygiene.constants.ts
 * @description Canonical timeout and retry delay constants for Chromium lock hygiene.
 */

export const CHROMIUM_LOCK_TIMINGS = {
  DEFAULT_UNLINK_RETRY_DELAY_MS: 150,
  PROCESS_KILL_TIMEOUT_MS: 5000,
  UNIX_PKILL_TIMEOUT_MS: 3000,
} as const;
