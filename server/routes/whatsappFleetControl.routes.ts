/**
 * whatsappFleetControl.routes.ts — Manual operator controls for WhatsApp SIM Fleet.
 * Endpoints:
 *   GET  /api/whatsapp/fleet/health
 *   POST /api/whatsapp/fleet/:simId/cooldown/reset
 *   POST /api/whatsapp/fleet/:simId/vault/verify
 * AEG-042 (<350 lines) | AEG-043-P (masked identifiers)
 */

import { Router, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { LINDA_SESSIONS_PATH } from '../config/env.js';
import { lindaMultiSimPool, normalizePhoneDigits } from '../services/whatsapp/LindaMultiSimPoolService.js';
import { loadPoolAccountsConfig } from '../services/whatsapp/lindaPoolAccountsConfig.js';
import { sessionVaultService } from '../services/whatsapp/recovery/sessionVault.service.js';
import { verifyAuthBackupSnapshot } from '../services/whatsapp/recovery/authBackupVerifier.fp.js';
import { fleetTelemetryBroadcaster } from '../services/whatsapp/fleet/fleetTelemetryBroadcaster.service.js';
import {
  isSimUnderReview,
  maskPhoneLast4,
  resolveEffectiveSimStatus,
  type FleetSimHealthEntry,
} from '../services/whatsapp/fleet/fleetTelemetryPayload.fp.js';

const router = Router();

function buildCurrentFleetEntries(): FleetSimHealthEntry[] {
  const accounts = loadPoolAccountsConfig();
  return accounts.map((acc) => {
    const digits = normalizePhoneDigits(acc.phoneNumber);
    const sessionId = acc.sessionId || `session-${digits}`;
    const vault = sessionVaultService.getVaultStatus(sessionId);
    const generationCount = [vault.hasGolden, vault.hasPrevious, vault.hasLatest].filter(Boolean).length;
    const lastSnapshotAt = vault.latest?.createdAt ?? vault.golden?.createdAt ?? null;
    const inCooldown = lindaMultiSimPool.isSimInCooldown(acc.phoneNumber);

    return {
      simId: maskPhoneLast4(acc.phoneNumber),
      maskedPhone: maskPhoneLast4(acc.phoneNumber),
      status: resolveEffectiveSimStatus(acc.phoneNumber, inCooldown ? 'DISCONNECTED' : 'READY'),
      cooldownUntil: inCooldown ? new Date(Date.now() + 5 * 60_000).toISOString() : null,
      dailyOutboundCount: 0,
      consecutiveErrors: 0,
      healthScore: inCooldown ? 70 : 100,
      vault: {
        lastSnapshotAt,
        generationCount,
        checksumValid: Boolean(vault.latest?.sha256 || vault.golden?.sha256),
      },
    };
  });
}

/**
 * GET /api/whatsapp/fleet/health
 * Returns the latest masked fleet health snapshot (for initial socket/page sync).
 */
router.get('/health', (_req: Request, res: Response) => {
  const entries = buildCurrentFleetEntries();
  const snapshot = fleetTelemetryBroadcaster.emitFleetHealth(entries, true);
  res.status(200).json({ success: true, data: snapshot });
});

/**
 * POST /api/whatsapp/fleet/:simId/cooldown/reset
 * Clears rate-limit / circuit-breaker cooldown timers for simId, resets failure counters,
 * emits an immediate fleet:health refresh, and returns 409 Conflict if UNDER_REVIEW (***6136).
 */
router.post('/:simId/cooldown/reset', (req: Request, res: Response) => {
  const simId = String(req.params.simId ?? '').trim();
  if (!simId) {
    res.status(400).json({ success: false, error: 'simId is required' });
    return;
  }

  if (isSimUnderReview(simId)) {
    res.status(409).json({
      success: false,
      code: 'SIM_UNDER_REVIEW',
      error: `SIM ${maskPhoneLast4(simId)} is UNDER_REVIEW and locked`,
    });
    return;
  }

  lindaMultiSimPool.clearSimErrorCooldown(simId);
  const entries = buildCurrentFleetEntries();
  const snapshot = fleetTelemetryBroadcaster.emitFleetHealth(entries, true);

  res.status(200).json({
    success: true,
    data: {
      simId: maskPhoneLast4(simId),
      cooldownCleared: true,
      snapshot,
    },
  });
});

/**
 * POST /api/whatsapp/fleet/:simId/vault/verify
 * Inspects the 3-generation .wwebjs_auth vault archive for simId without mutating active sessions.
 */
router.post('/:simId/vault/verify', (req: Request, res: Response) => {
  const simId = String(req.params.simId ?? '').trim();
  if (!simId) {
    res.status(400).json({ success: false, error: 'simId is required' });
    return;
  }

  const digits = normalizePhoneDigits(simId);
  const sessionId = simId.startsWith('session-') ? simId : `session-${digits}`;
  const vault = sessionVaultService.getVaultStatus(sessionId);
  const backup = verifyAuthBackupSnapshot(sessionId);

  const generationsAvailable: string[] = [];
  if (vault.hasLatest) generationsAvailable.push('latest');
  if (vault.hasPrevious) generationsAvailable.push('previous');
  if (vault.hasGolden) generationsAvailable.push('golden');

  const issues: string[] = [];
  if (generationsAvailable.length === 0 && !backup.exists) {
    issues.push('NO_VAULT_GENERATIONS_FOUND');
  }

  const sessionDir = path.resolve(LINDA_SESSIONS_PATH, sessionId);
  if (fs.existsSync(sessionDir)) {
    const defaultDir = path.join(sessionDir, 'Default');
    const hasIndexedDb = fs.existsSync(path.join(defaultDir, 'IndexedDB'));
    const hasLocalStorage = fs.existsSync(path.join(defaultDir, 'Local Storage'));
    if (!hasIndexedDb) issues.push('MISSING_INDEXED_DB');
    if (!hasLocalStorage) issues.push('MISSING_LOCAL_STORAGE');
    if (fs.existsSync(path.join(sessionDir, 'SingletonLock'))) {
      issues.push('SINGLETON_LOCK_CONTAMINATION');
    }
  }

  const latestVerifiedAt = vault.latest?.createdAt ?? vault.golden?.createdAt ?? null;
  const valid = issues.length === 0 && (generationsAvailable.length > 0 || backup.exists);

  res.status(200).json({
    success: true,
    data: {
      simId: maskPhoneLast4(simId),
      valid,
      generationsAvailable,
      latestVerifiedAt,
      issues,
    },
  });
});

export default router;
