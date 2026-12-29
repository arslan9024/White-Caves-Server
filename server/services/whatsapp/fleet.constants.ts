// server/services/whatsapp/fleet.constants.ts
/**
 * Single Source of Truth for WhatsApp Fleet constants (AEG-042 / TURING-SSOT-021).
 *
 * Bijective Identity & Path Invariants:
 * - phoneDigits   = canonical E.164 digits without `+` (e.g. `971505760056`)
 * - sessionId     = `session-${phoneDigits}`
 * - sessionDir    = `${FLEET_AUTH_DIR}/session-${phoneDigits}` (.wwebjs_auth/session-${phoneDigits})
 * - backupArchive = `${FLEET_BACKUP_DIR}/${phoneDigits}.tar.gz`
 *
 * Fleet Lifecycle State Machine:
 * - Cold:      !exists(sessionDir) -> DISCONNECTED
 * - Pair Once: DISCONNECTED -> CLEANING_LOCKS -> CODE_READY (8-digit) -> READY (writes LocalAuth)
 * - Reconnect: exists(sessionDir) -> boot(sessionDir) -> READY (zero re-pairing)
 */
export const FLEET_MASTER_SESSION_ID = 'session-master' as const;
export const FLEET_MASTER_CLIENT_ID = 'master' as const;
export const FLEET_MASTER_PHONE_DIGITS = '971505760056' as const;
export const FLEET_MASTER_DISK_SESSION_ID = `session-${FLEET_MASTER_PHONE_DIGITS}` as const;

export const FLEET_READY_STATUSES = new Set<string>(['READY', 'ONLINE', 'CONNECTED']);

export const FLEET_AUTH_DIR = '.wwebjs_auth' as const;
export const FLEET_BACKUP_DIR = '.wwebjs_auth_backups' as const;
export const FLEET_DEVICE_STATUS_DIR = 'data/device-status' as const;

export const FLEET_SYNC_COOLDOWN_MS = 10_000;
export const FLEET_MASTER_HOURLY_LIMIT = 40;
export const FLEET_SERVANT_HOURLY_LIMIT = 20;
export const FLEET_PAIR_RETRY_AFTER_SEC = 30;
