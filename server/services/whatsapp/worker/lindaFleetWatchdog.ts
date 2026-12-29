/**
 * lindaFleetWatchdog.ts — Periodic Fleet Keep-Alive Watchdog.
 * Revives persisted LocalAuth sessions that dropped to `disconnected` or `error`
 * (or failed initial boot restore), while respecting UNDER_REVIEW, auth_failure/LOGOUT,
 * and circuit-breaker cooldowns (TURING-HARDWARE-FAILFAST-020, AEG-042).
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { getWhatsAppEngine } from '../WhatsAppEngine.js';
import type { WhatsAppEngine } from '../engine/whatsAppEngineCore.js';
import { sanitizeSessionLocks } from '../engine/localAuthLockSanitizer.js';
import { fleetCircuitBreaker } from '../engine/simCircuitBreaker.js';
import { WhatsAppEngineStatus } from '../engine/whatsAppEngineTypes.js';
import { CANONICAL_AUTH_ROOT_DIR } from '../fleet/fleetRoles.constants.js';
import { normalizePhoneDigits } from '../fleet/fleetCanonicalIndex.fp.js';
import { FLEET_MASTER_PHONE_DIGITS } from '../fleet.constants.js';
import { maskPhoneLast4 } from '../fleet/fleetTelemetryPayload.fp.js';
import { BACKUP_ROOT_DIR } from '../sessionPersistence.constants.js';
import { LINDA_SESSIONS_PATH } from '../../../config/env.js';
import { isWorkerSessionUnderReview } from './lindaWorkerAutoRestore.js';

export interface FleetWatchdogOptions {
  isShuttingDown: () => boolean;
  wireEngineEvents: (engine: WhatsAppEngine) => void;
  intervalMs?: number;
}

const DEFAULT_WATCHDOG_INTERVAL_MS = 60_000;
const REVIVE_COOLDOWN_MS = 120_000;

export function startFleetWatchdog(opts: FleetWatchdogOptions): () => void {
  const intervalMs = Math.max(
    15_000,
    opts.intervalMs ?? Number(process.env.LINDA_WATCHDOG_INTERVAL_MS ?? DEFAULT_WATCHDOG_INTERVAL_MS),
  );
  const lastAttemptAt = new Map<string, number>();
  let tickInProgress = false;

  const timer = setInterval(() => {
    if (opts.isShuttingDown() || tickInProgress) return;
    tickInProgress = true;
    void runWatchdogTick(opts, lastAttemptAt).finally(() => {
      tickInProgress = false;
    });
  }, intervalMs);

  timer.unref?.();
  return () => clearInterval(timer);
}

export function restoreMissingBackupsFromVault(canonicalAuthRoot: string): void {
  const backupsRoot = path.resolve(process.cwd(), BACKUP_ROOT_DIR);
  if (!fs.existsSync(backupsRoot)) return;
  fs.mkdirSync(canonicalAuthRoot, { recursive: true });

  for (const entry of fs.readdirSync(backupsRoot, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith('.tar.gz')) continue;
    const rawKey = entry.name.slice(0, -'.tar.gz'.length);
    const phoneDigits = normalizePhoneDigits(rawKey, FLEET_MASTER_PHONE_DIGITS);
    if (!phoneDigits || isWorkerSessionUnderReview(phoneDigits)) continue;

    const sessionDir = path.join(canonicalAuthRoot, `session-${phoneDigits}`);
    if (fs.existsSync(path.join(sessionDir, 'Default'))) continue;

    const archivePath = path.join(backupsRoot, entry.name);
    try {
      execFileSync('tar', ['-xzf', archivePath, '-C', canonicalAuthRoot], { stdio: 'ignore' });
      console.log(
        `[FleetWatchdog] Auto-restored missing profile session-${maskPhoneLast4(phoneDigits)} from ${entry.name}`,
      );
    } catch (err: unknown) {
      console.warn(`[FleetWatchdog] Failed to extract ${entry.name}:`, err);
    }
  }
}

async function runWatchdogTick(
  opts: FleetWatchdogOptions,
  lastAttemptAt: Map<string, number>,
): Promise<void> {
  const canonicalAuthRoot = path.resolve(
    process.cwd(),
    process.env.WWEBJS_AUTH_ROOT || CANONICAL_AUTH_ROOT_DIR,
  );
  restoreMissingBackupsFromVault(canonicalAuthRoot);
  const roots = [canonicalAuthRoot, LINDA_SESSIONS_PATH];
  const now = Date.now();

  for (const root of roots) {
    if (opts.isShuttingDown() || !fs.existsSync(root)) continue;
    for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
      if (opts.isShuttingDown()) return;
      if (!entry.isDirectory() || !entry.name.startsWith('session-')) continue;

      const clientId = entry.name.slice('session-'.length);
      if (!clientId || isWorkerSessionUnderReview(clientId)) continue;

      const sessionDir = path.join(root, entry.name);
      if (!fs.existsSync(path.join(sessionDir, 'Default'))) continue;

      const engine = getWhatsAppEngine(clientId, {
        sessionPath: path.dirname(sessionDir),
        autoRestart: true,
      });
      const stats = engine.getStats();

      // Only revive sessions that are actually DISCONNECTED or ERROR
      if (
        stats.isConnected ||
        (stats.status !== WhatsAppEngineStatus.DISCONNECTED &&
          stats.status !== WhatsAppEngineStatus.ERROR)
      ) {
        continue;
      }

      if (!fleetCircuitBreaker.canAttempt(clientId)) continue;

      const prev = lastAttemptAt.get(clientId) ?? 0;
      if (now - prev < REVIVE_COOLDOWN_MS) continue;

      lastAttemptAt.set(clientId, now);
      sanitizeSessionLocks(sessionDir);
      opts.wireEngineEvents(engine);

      try {
        console.log(`[FleetWatchdog] Reviving ${clientId} (was ${stats.status})...`);
        await engine.initialize();
        console.log(`[FleetWatchdog] Revived ${clientId} successfully.`);
      } catch (err: unknown) {
        console.warn(`[FleetWatchdog] Revive attempt failed for ${clientId}:`, err);
      }

      // Revive at most 1 disconnected SIM per tick to avoid Chromium CPU/RAM spikes
      return;
    }
  }
}
