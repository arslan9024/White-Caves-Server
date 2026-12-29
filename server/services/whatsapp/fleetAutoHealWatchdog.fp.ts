/**
 * fleetAutoHealWatchdog.fp.ts — Pure FP helpers extracted from FleetAutoHealWatchdog
 * for slot-index shift evaluation, path sanitization, heartbeat probe mapping, and rollback payloads.
 * AEG-042 (<350 lines, 12-Way Wilkes FP split) | AEG-043-P (masked IDs) | AEG-063 (Zero fs/service imports)
 */

import path from 'node:path';
import { FLEET_MASTER_PHONE_DIGITS } from './fleet.constants.js';
import {
  isSovereignMasterPhone,
  normalizePhoneDigits,
  resolveSimSlotIndex,
} from './fleet/fleetCanonicalIndex.fp.js';
import { maskPhoneLast4 } from './fleet/fleetTelemetryPayload.fp.js';
import { evaluateAlternatingHourShift } from './scheduleGuard.fp.js';
import type { SimAttemptState, VaultRollbackEvent, WatchdogSimEntry } from './FleetAutoHealWatchdog.types.js';

export const TRANSIENT_SNAPSHOT_EXCLUDES = new Set([
  'SingletonLock',
  'SingletonSocket',
  'SingletonCookie',
  'Lockfile',
  'DevToolsActivePort',
  'GPUCache',
  'Code Cache',
  'Crashpad',
  'ShaderCache',
]);

export function shouldCopySnapshotPath(src: string): boolean {
  return !TRANSIENT_SNAPSHOT_EXCLUDES.has(path.basename(src));
}

export function sanitizeVaultKey(phoneDigits: string): string {
  const normalized = normalizePhoneDigits(phoneDigits, FLEET_MASTER_PHONE_DIGITS);
  if (normalized) return normalized;
  return phoneDigits.replace(/[^a-zA-Z0-9_-]/g, '').replace(/^session-/, '');
}

export function resolveWatchdogSessionDir(sessionsRoot: string, phoneDigits: string): string {
  return path.join(sessionsRoot, `session-${sanitizeVaultKey(phoneDigits)}`);
}

export function resolveEntrySlotIndex(
  orderedEntries: readonly WatchdogSimEntry[],
  phoneDigits: string,
): number {
  if (isSovereignMasterPhone(phoneDigits)) {
    return 0;
  }
  const idx = resolveSimSlotIndex(orderedEntries, phoneDigits);
  if (idx < 0) {
    return 1;
  }
  const hasMaster = orderedEntries.some((entry) => isSovereignMasterPhone(entry.phoneDigits));
  return hasMaster ? Math.max(1, idx) : 1 + idx;
}

export function evaluateEntryShiftWindow(
  entry: WatchdogSimEntry,
  orderedEntries: readonly WatchdogSimEntry[],
  nowMs: number,
): { readonly allowed: boolean; readonly reason: string } {
  const slotIndex = resolveEntrySlotIndex(orderedEntries, entry.phoneDigits);
  return evaluateAlternatingHourShift(slotIndex, nowMs);
}

export function buildVaultRollbackEvent(
  phoneDigits: string,
  rolledBackFrom: string[],
  restoredSnapshot: string | null,
  nowMs: number,
): VaultRollbackEvent {
  return {
    phoneDigits: maskPhoneLast4(phoneDigits),
    rolledBackFrom,
    restoredSnapshot,
    timestamp: new Date(nowMs).toISOString(),
  };
}

export function buildHeartbeatProbes(
  entries: readonly WatchdogSimEntry[],
  probeSimHeartbeat: (phoneDigits: string) => Promise<boolean>,
): Array<{ phoneDigits: string; getState: () => Promise<string | null> }> {
  return entries.map((e) => ({
    phoneDigits: e.phoneDigits,
    getState: async () => ((await probeSimHeartbeat(e.phoneDigits)) ? 'CONNECTED' : 'DISCONNECTED'),
  }));
}

export function createOrResetAttemptState(
  existing: SimAttemptState | undefined,
  nowMs: number,
): SimAttemptState {
  const today = new Date(nowMs).toISOString().slice(0, 10);
  if (!existing) {
    return {
      lastStatus: 'UNKNOWN',
      attemptCount: 0,
      dailyPairingCount: 0,
      dailyResetDay: today,
    };
  }
  if (existing.dailyResetDay !== today) {
    existing.dailyPairingCount = 0;
    existing.dailyResetDay = today;
  }
  return existing;
}
