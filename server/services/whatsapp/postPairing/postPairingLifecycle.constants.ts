/**
 * postPairingLifecycle.constants.ts — SSOT constants for Post-Pairing Lifecycle.
 * AEG-042 (12-Way Constants) | TURING-SSOT-021
 */

export const POST_PAIRING_HEARTBEAT_INTERVAL_MS = 30_000;
export const POST_PAIRING_KEEP_ALIVE_INTERVAL_MS = 60_000;
export const POST_PAIRING_MAX_RECONNECT_ATTEMPTS = 5;
export const POST_PAIRING_BACKOFF_BASE_MS = 2_000;

export const POST_PAIRING_FAIL_FAST_REASONS = new Set<string>([
  'LOGOUT',
  'UNPAIRED',
  'BANNED',
  '429',
  'RATE_LIMIT',
]);
