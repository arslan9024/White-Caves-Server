/**
 * lindaWorkerAutoRestore.ts — Isolated worker boot auto-restore helper.
 * Discovers saved LocalAuth profiles across `.wwebjs_auth` & `.linda-sessions`,
 * skips UNDER_REVIEW SIMs, passes explicit `{ sessionPath, autoRestart }`,
 * and runs single-attempt initialize (TURING-HARDWARE-FAILFAST-020, AEG-042).
 */

import fs from 'node:fs';
import path from 'node:path';
import { LINDA_SESSIONS_PATH } from '../../../config/env.js';
import { getWhatsAppEngine } from '../WhatsAppEngine.js';
import type { WhatsAppEngine } from '../engine/whatsAppEngineCore.js';
import { sanitizeSessionLocks } from '../engine/localAuthLockSanitizer.js';
import { isReservedUnderReviewDigits, parseCanonicalSimIndex } from '../fleet/fleetCanonicalIndex.fp.js';
import { fleetRolePolicyService } from '../fleet/fleetRolePolicy.service.js';
import { CANONICAL_AUTH_ROOT_DIR } from '../fleet/fleetRoles.constants.js';
import { isSimUnderReview } from '../fleet/fleetTelemetryPayload.fp.js';
import { loadPoolAccountsConfig } from '../lindaPoolAccountsConfig.js';
import { isPidAlive } from '../chromiumLockHygiene.service.js';
import { restoreMissingBackupsFromVault } from './lindaFleetWatchdog.js';

export function isWorkerSessionUnderReview(clientId: string): boolean {
  if (!clientId) return false;
  if (
    isReservedUnderReviewDigits(clientId) ||
    isSimUnderReview(clientId) ||
    fleetRolePolicyService.isSimUnderReviewSync(clientId)
  ) {
    return true;
  }
  const simIndex = parseCanonicalSimIndex(clientId);
  const matched = loadPoolAccountsConfig().find(
    (acc) =>
      acc.id === clientId ||
      acc.sessionId === `session-${clientId}` ||
      (simIndex !== null && acc.simIndex === simIndex),
  );
  if (!matched) return false;
  return (
    isReservedUnderReviewDigits(matched.phoneNumber) ||
    isSimUnderReview(matched.phoneNumber) ||
    fleetRolePolicyService.isSimUnderReviewSync(matched.phoneNumber)
  );
}

export interface AutoRestoreOptions {
  isShuttingDown: () => boolean;
  wireEngineEvents: (engine: WhatsAppEngine) => void;
}

export async function autoRestoreSavedSessions(opts: AutoRestoreOptions): Promise<void> {
  await fleetRolePolicyService.ensureBootstrapped().catch(() => undefined);

  const canonicalAuthRoot = path.resolve(
    process.cwd(),
    process.env.WWEBJS_AUTH_ROOT || CANONICAL_AUTH_ROOT_DIR,
  );
  restoreMissingBackupsFromVault(canonicalAuthRoot);
  const roots = [canonicalAuthRoot, LINDA_SESSIONS_PATH];
  const staggerMs = Math.max(0, Number(process.env.LINDA_BOOT_STAGGER_MS ?? 12000));
  const discovered = new Map<string, string>();

  for (const root of roots) {
    if (!fs.existsSync(root)) continue;
    for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
      if (!entry.isDirectory() || !entry.name.startsWith('session-')) continue;
      const clientId = entry.name.slice('session-'.length);
      if (!clientId || discovered.has(clientId)) continue;
      const sessionDir = path.join(root, entry.name);
      if (!fs.existsSync(path.join(sessionDir, 'Default'))) continue;
      if (isWorkerSessionUnderReview(clientId)) {
        console.log(`[LindaSessionWorker] Skipping UNDER_REVIEW session: ${clientId}`);
        continue;
      }
      discovered.set(clientId, sessionDir);
    }
  }

  if (discovered.size === 0) {
    console.log('[LindaSessionWorker] No persisted LocalAuth sessions found for boot auto-restore.');
    return;
  }

  console.log(
    `[LindaSessionWorker] Auto-restoring ${discovered.size} persisted LocalAuth session(s) with ${staggerMs}ms stagger...`,
  );
  let index = 0;
  for (const [clientId, sessionDir] of discovered) {
    if (opts.isShuttingDown()) break;
    const isUnderReview = isWorkerSessionUnderReview(clientId);
    if (isUnderReview) {
      console.log(`[LindaSessionWorker] Skipping UNDER_REVIEW session: ${clientId}`);
      continue;
    }

    const pidFile = path.join(sessionDir, 'session.pid');
    if (fs.existsSync(pidFile)) {
      const pid = Number(fs.readFileSync(pidFile, 'utf8').trim());
      if (isPidAlive(pid) && pid !== process.pid) {
        console.warn(`[LindaSessionWorker] Skipping ${clientId}: active PID ${pid} still alive.`);
        continue;
      }
    }

    const cleaned = sanitizeSessionLocks(sessionDir).filter((r) => r.deleted);
    if (cleaned.length > 0) {
      console.log(
        `[LindaSessionWorker] Cleaned ${cleaned.length} stale lockfile(s) for ${clientId}: ${cleaned.map((c) => c.file).join(', ')}`,
      );
    }

    try {
      const engine = getWhatsAppEngine(clientId, {
        sessionPath: path.dirname(sessionDir),
        autoRestart: !isUnderReview,
      });
      opts.wireEngineEvents(engine);
      await engine.initialize();
      console.log(`[LindaSessionWorker] Auto-restored session: ${clientId}`);
    } catch (err: unknown) {
      console.error(`[LindaSessionWorker] Single-attempt auto-restore failed for ${clientId}:`, err);
    }

    index += 1;
    if (index < discovered.size && staggerMs > 0 && !opts.isShuttingDown()) {
      await new Promise((r) => setTimeout(r, staggerMs));
    }
  }
}
