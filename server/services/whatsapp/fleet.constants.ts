// server/services/whatsapp/fleet.constants.ts
/**
 * Single Source of Truth for WhatsApp Fleet constants (AEG-042 / TURING-SSOT-021).
 *
 * Bijective Identity & Path Invariants:
 * - simId(N)      = `sim-${N}`
 * - sessionId(N)  = `session-sim-${N}`
 * - sessionDir(N) = `${FLEET_AUTH_DIR}/session-sim-${N}` (.wwebjs_auth/session-sim-${N})
 * - resolve(x)    -> preMatchedAccount(x) -> N -> (simId(N), sessionId(N), sessionDir(N))
 *
 * Fleet Lifecycle State Machine:
 * - Cold:      !exists(sessionDir(N)) -> DISCONNECTED
 * - Pair Once: DISCONNECTED -> CLEANING_LOCKS -> CODE_READY (8-digit) -> READY (writes LocalAuth)
 * - Reconnect: exists(sessionDir(N)) -> boot(sessionDir(N)) -> READY (zero re-pairing)
 */
export const FLEET_MASTER_SESSION_ID = 'session-master' as const;
export const FLEET_MASTER_SIM_ALIAS = 'sim-0' as const;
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
