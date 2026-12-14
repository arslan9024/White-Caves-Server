/**
 * fleetReconnect.constants.ts — Typed as const runtime states, lockfile patterns,
 * and resilience thresholds for WhatsApp SIM Fleet teardown-first reconnect.
 * AEG-042 (<350 lines) | AEG-046 (Constants)
 */

export const FLEET_RUNTIME_STATES = {
  DISCONNECTED: 'DISCONNECTED',
  PAIRING: 'PAIRING',
  PAIRED_STALE: 'PAIRED_STALE',
  RECONNECTING: 'RECONNECTING',
  READY: 'READY',
  AUTH_EXPIRED: 'AUTH_EXPIRED',
  UNDER_REVIEW: 'UNDER_REVIEW',
  PROBATION_2X_STRICT: 'PROBATION_2X_STRICT',
} as const;

export type FleetRuntimeState =
  (typeof FLEET_RUNTIME_STATES)[keyof typeof FLEET_RUNTIME_STATES];

export const CHROMIUM_LOCK_PATTERNS = [
  'SingletonLock',
  'SingletonCookie',
  'SingletonSocket',
  'lockfile',
] as const;

export const RECONNECT_DEFAULTS = {
  BROWSER_CLOSE_TIMEOUT_MS: 5_000,
  HEARTBEAT_INTERVAL_MS: 15_000,
  MAX_CONSECUTIVE_FAILURES: 5,
  PAIRING_COOLDOWN_MS: 14_000,
  MAX_BROWSER_RSS_MB: 450,
  RECONNECT_LATENCY_ALERT_MS: 20_000,
} as const;
