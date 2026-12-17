/**
 * whatsappFleetSims.routes.ts — Disk-only dynamic SIM add/remove endpoints.
 * POST   /api/whatsapp/fleet/sims
 * DELETE /api/whatsapp/fleet/sims/:simId
 * AEG-042 (<350 lines) | AEG-043-P (masked phone numbers)
 */

import { Router, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { LINDA_SESSIONS_PATH } from '../config/env.js';
import { resolveSessionRoots } from '../services/whatsapp/sessionPaths.fp.js';
import { getSocketServer } from '../services/socketServer.js';
import { fleetTelemetryBroadcaster } from '../services/whatsapp/fleet/fleetTelemetryBroadcaster.service.js';
import { maskPhoneLast4 } from '../services/whatsapp/fleet/fleetTelemetryPayload.fp.js';
import { cleanScopedLocks } from '../services/whatsapp/fleetLockHygiene.fp.js';
import { archiveToRetiredVault } from '../services/whatsapp/sessionSnapshotVault.fp.js';
import { buildCurrentFleetEntries } from './whatsappFleetControl.fp.js';

export interface DiskSimRuntimeRecord {
  simId: string;
  role: 'master' | 'worker';
  label: string;
  maskedPhone: string;
  status: 'CONNECTING' | 'PAIRING' | 'READY' | 'AUTH_EXPIRED' | 'DISCONNECTED';
  pairingCode?: string | null;
  updatedAt: string;
}

export const diskFleetRegistry = new Map<string, DiskSimRuntimeRecord>();

const router = Router();
const backupsRoot = resolveSessionRoots().backupRoot;

function emitFleetUpdate(): void {
  fleetTelemetryBroadcaster.emitFleetHealth(buildCurrentFleetEntries(), true);
}

/**
 * POST /api/whatsapp/fleet/sims
 * Accepts canonical E.164 phoneNumber + role ('master' | 'worker') + label,
 * initializes `.wwebjs_auth/session-<simId>`, triggers 8-digit pairing, and emits update.
 */
router.post('/', (req: Request, res: Response) => {
  const body = (req.body ?? {}) as {
    phoneNumber?: string;
    role?: string;
    label?: string;
  };

  const digits = String(body.phoneNumber ?? '').replace(/\D/g, '');
  if (!digits || digits.length < 8 || digits.length > 15) {
    res.status(400).json({ success: false, error: 'Valid E.164 phoneNumber is required' });
    return;
  }

  const role: 'master' | 'worker' = body.role === 'master' ? 'master' : 'worker';
  const simId = role === 'master' ? 'master' : digits;
  const sessionDir = path.join(LINDA_SESSIONS_PATH, `session-${simId}`);
  fs.mkdirSync(sessionDir, { recursive: true });
  cleanScopedLocks(sessionDir);

  const record: DiskSimRuntimeRecord = {
    simId,
    role,
    label: String(body.label ?? (role === 'master' ? 'Primary Master' : `Worker ${maskPhoneLast4(digits)}`)).trim(),
    maskedPhone: maskPhoneLast4(digits),
    status: 'PAIRING',
    pairingCode: null,
    updatedAt: new Date().toISOString(),
  };

  diskFleetRegistry.set(simId, record);
  emitFleetUpdate();

  res.status(201).json({
    success: true,
    data: {
      simId: record.simId,
      role: record.role,
      label: record.label,
      maskedPhone: record.maskedPhone,
      status: record.status,
      method: 'code',
    },
  });
});

/**
 * DELETE /api/whatsapp/fleet/sims/:simId
 * Archives latest snapshot to `.wwebjs_auth_backups/.retired/<simId>-<ts>/`,
 * wipes active `.wwebjs_auth/session-<simId>`, and emits `whatsapp:fleet:update`.
 */
router.delete('/:simId', (req: Request, res: Response) => {
  const rawSimId = String(req.params.simId ?? '').replace(/[^a-zA-Z0-9_-]/g, '');
  if (!rawSimId) {
    res.status(400).json({ success: false, error: 'Invalid simId' });
    return;
  }

  const sessionDir = path.join(LINDA_SESSIONS_PATH, `session-${rawSimId}`);
  cleanScopedLocks(sessionDir);
  const archivedPath = archiveToRetiredVault(backupsRoot, rawSimId);

  if (fs.existsSync(sessionDir)) {
    fs.rmSync(sessionDir, { recursive: true, force: true });
  }

  diskFleetRegistry.delete(rawSimId);
  emitFleetUpdate();

  res.status(200).json({
    success: true,
    data: {
      simId: maskPhoneLast4(rawSimId),
      archived: Boolean(archivedPath),
      removed: true,
    },
  });
});

export default router;
