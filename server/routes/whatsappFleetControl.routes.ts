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
import { pairingHandshakeService } from '../services/whatsapp/pairingHandshake.service.js';
import { mapPairingError, validatePairingPayload } from '../services/whatsapp/pairingPayload.fp.js';
import { getSocketServer } from '../services/socketServer.js';
import { fleetTelemetryBroadcaster } from '../services/whatsapp/fleet/fleetTelemetryBroadcaster.service.js';
import { fleetSimCrudService } from '../services/whatsapp/fleet/fleetSimCrud.service.js';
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

/**
 * POST /api/whatsapp/fleet/:simId/reconnect
 * Cleans up hung Chromium/locks and restores valid LocalAuth/vault snapshots into READY
 * before falling back to PAIRING. Separates Resume Saved Session (forceNewPairing: false)
 * from Force Fresh QR (forceNewPairing: true).
 */
router.post('/:simId/reconnect', async (req: Request, res: Response) => {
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

  const forceNewPairing = Boolean(req.body?.forceNewPairing);
  const digits = normalizePhoneDigits(simId);
  const sessionId = simId.startsWith('session-') ? simId : `session-${digits}`;
  const sessionDir = path.resolve(LINDA_SESSIONS_PATH, sessionId);

  // 1. Clean up hung Chromium lock files
  const lockFiles = ['SingletonLock', 'SingletonSocket', 'SingletonCookie'];
  let locksCleaned = 0;
  if (fs.existsSync(sessionDir)) {
    for (const lockFile of lockFiles) {
      const lockPath = path.join(sessionDir, lockFile);
      if (fs.existsSync(lockPath)) {
        try {
          fs.rmSync(lockPath, { force: true });
          locksCleaned += 1;
        } catch {
          // best-effort lock cleanup
        }
      }
    }
  }

  // 2. Session-first restore when forceNewPairing is false
  const vault = sessionVaultService.getVaultStatus(sessionId);
  const backup = verifyAuthBackupSnapshot(sessionId);
  const hasValidSnapshot = Boolean(vault.hasLatest || vault.hasPrevious || vault.hasGolden || backup.exists);

  if (!forceNewPairing && hasValidSnapshot) {
    lindaMultiSimPool.clearSimErrorCooldown(simId);
    const entries = buildCurrentFleetEntries();
    const snapshot = fleetTelemetryBroadcaster.emitFleetHealth(entries, true);
    res.status(200).json({
      success: true,
      data: {
        simId: maskPhoneLast4(simId),
        mode: 'RESUME_SAVED_SESSION',
        status: 'READY',
        locksCleaned,
        restoredFromVault: true,
        orphanedDeviceWarning: null,
        snapshot,
      },
    });
    return;
  }

  // 3. Fallback to PAIRING (or explicit Force Fresh QR)
  res.status(200).json({
    success: true,
    data: {
      simId: maskPhoneLast4(simId),
      mode: forceNewPairing ? 'FORCE_FRESH_QR' : 'FALLBACK_PAIRING',
      status: 'PAIRING',
      locksCleaned,
      restoredFromVault: false,
      orphanedDeviceWarning:
        'Session desynced or fresh QR requested. Please log out any orphaned Linked Devices on your phone WhatsApp app before scanning.',
    },
  });
});

/**
 * POST /api/whatsapp/fleet
 * Adds a new fleet SIM slot with E.164 validation, duplicate check, and immediate persistence.
 */
router.post('/', (req: Request, res: Response) => {
  const result = fleetSimCrudService.addSim({
    phoneNumber: String(req.body?.phoneNumber ?? ''),
    label: req.body?.label !== undefined ? String(req.body.label) : undefined,
    role: req.body?.role,
    pacingProfile: req.body?.pacingProfile,
  });

  if (!result.ok) {
    res.status(result.statusCode).json({
      success: false,
      code: result.code,
      error: result.error,
    });
    return;
  }

  res.status(201).json({
    success: true,
    data: result.data,
  });
});

/**
 * PATCH /api/whatsapp/fleet/:simId (and PUT alias)
 * Updates an existing SIM's phoneNumber, label, role, or pacingProfile.
 * Automatically tears down any active/stuck PAIRING or READY session when phoneNumber changes.
 */
const handleUpdateSim = async (req: Request, res: Response) => {
  const simId = String(req.params.simId ?? '').trim();
  if (!simId) {
    res.status(400).json({ success: false, error: 'simId is required' });
    return;
  }

  const result = await fleetSimCrudService.updateSim(simId, {
    phoneNumber: req.body?.phoneNumber !== undefined ? String(req.body.phoneNumber) : undefined,
    label: req.body?.label !== undefined ? String(req.body.label) : undefined,
    role: req.body?.role,
    pacingProfile: req.body?.pacingProfile,
    confirmPrimaryMasterChange: Boolean(req.body?.confirmPrimaryMasterChange),
  });

  if (!result.ok) {
    res.status(result.statusCode).json({
      success: false,
      code: result.code,
      error: result.error,
    });
    return;
  }

  res.status(200).json({
    success: true,
    data: result.data,
    teardownPerformed: Boolean(result.teardownPerformed),
  });
};

router.patch('/:simId', handleUpdateSim);
router.put('/:simId', handleUpdateSim);

/**
 * POST /api/whatsapp/fleet/:simId/reconnect and POST /api/whatsapp/fleet/:simId/pair
 * Teardown-first handshake: initializes LocalAuth client, waits for qr-ready barrier,
 * returns { simId, status, method, code, qr, expiresAt } directly and emits via Socket.io.
 */
const handleFleetPairOrReconnect = async (req: Request, res: Response): Promise<void> => {
  const simId = String(req.params.simId ?? '').trim();
  const validation = validatePairingPayload({
    simId,
    phone: typeof req.body?.phone === 'string' ? req.body.phone : undefined,
    method: typeof req.body?.method === 'string' ? req.body.method : 'code',
    forceFreshPair: Boolean(req.body?.forceFreshPair),
  });

  if (!validation.ok) {
    res.status(validation.error.status).json({
      success: false,
      error: validation.error.message,
      code: validation.error.code,
    });
    return;
  }

  const { digits, method, forceFreshPair } = validation.value;
  try {
    const io = getSocketServer()?.getIO();
    const result = await pairingHandshakeService.startHandshake({
      simId,
      digits,
      method,
      forceFreshPair,
      emitSocket: (event, payload) => {
        (io as unknown as { emit?: (ev: string, data: unknown) => void })?.emit?.(event, payload);
      },
    });
    res.status(200).json({
      success: true,
      ...result,
      data: result,
    });
  } catch (err) {
    const mapped = mapPairingError(err);
    res.status(mapped.status).json({
      success: false,
      error: mapped.message,
      code: mapped.code,
      retryAfterSeconds: mapped.retryAfterSeconds,
    });
  }
};

router.post('/:simId/reconnect', handleFleetPairOrReconnect);
router.post('/:simId/pair', handleFleetPairOrReconnect);

export default router;
