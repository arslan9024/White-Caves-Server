// server/services/whatsapp/reconcileFleetSession.service.ts
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  FLEET_AUTH_DIR,
  FLEET_DEVICE_STATUS_DIR,
  FLEET_MASTER_SESSION_ID,
} from './fleet.constants.js';
import { promoteSimReadyState } from './promoteSimReadyState.js';
import {
  canonicalizeMasterSessionId,
  getCanonicalMasterDigits,
  MASTER_SESSION_ID,
} from './sessionIdCodec.fp.js';
import { whatsAppFleetPersistenceService } from './WhatsAppFleetPersistenceService.js';
import { sessionSnapshotVaultService } from './lifecycle/sessionSnapshotVault.service.js';
import type { ReconcileSessionResult } from './fleet.types.js';

/**
 * Persists `retryAfterUntil` (epoch ms) into the SIM's disk status JSON and DB
 * whenever HTTP 429 or PairingRateLimitError occurs.
 */
export async function persistSimRateLimitCooldown(
  rawSimId: string,
  retryAfterSeconds: number,
): Promise<number> {
  const sessionId = canonicalizeMasterSessionId(rawSimId);
  const isMaster = sessionId === MASTER_SESSION_ID;
  const retryAfterUntil = Date.now() + Math.max(1, Math.ceil(retryAfterSeconds)) * 1000;

  if (isMaster) {
    const masterDigits = getCanonicalMasterDigits();
    const statusPath = path.resolve(process.cwd(), FLEET_DEVICE_STATUS_DIR, `${masterDigits}.json`);
    try {
      const existingRaw = await fs.readFile(statusPath, 'utf8').catch(() => '{}');
      const existing = JSON.parse(existingRaw) as Record<string, unknown>;
      await fs.mkdir(path.dirname(statusPath), { recursive: true });
      await fs.writeFile(
        statusPath,
        JSON.stringify({ ...existing, retryAfterUntil, updatedAt: new Date().toISOString() }, null, 2) + '\n',
        'utf8',
      );
    } catch {
      // Best-effort disk persistence
    }
  }

  await whatsAppFleetPersistenceService
    .recordLifecycleEvent({
      sessionId,
      simId: isMaster ? 'sim-0' : sessionId,
      eventType: 'DISCONNECTED',
      state: 'RATE_LIMITED',
      reason: `429 cooldown until ${new Date(retryAfterUntil).toISOString()}`,
      metadata: { retryAfterUntil },
    })
    .catch(() => undefined);

  return retryAfterUntil;
}

/**
 * Reconciles master session state on boot or reconnect:
 * if `.wwebjs_auth/session-master` exists or `device-status/<master>.json` has `deviceLinked: true`,
 * atomically promotes to READY with canonical `session-master` ID.
 */
export async function reconcileMasterSessionOnBoot(): Promise<ReconcileSessionResult> {
  const masterDigits = getCanonicalMasterDigits();
  const statusPath = path.resolve(process.cwd(), FLEET_DEVICE_STATUS_DIR, `${masterDigits}.json`);
  const authPath = path.resolve(process.cwd(), FLEET_AUTH_DIR, FLEET_MASTER_SESSION_ID);

  let deviceLinked = false;
  let retryAfterUntil: number | null = null;
  try {
    const raw = await fs.readFile(statusPath, 'utf8');
    const parsed = JSON.parse(raw) as { deviceLinked?: boolean; retryAfterUntil?: number };
    deviceLinked = Boolean(parsed.deviceLinked);
    if (typeof parsed.retryAfterUntil === 'number' && Number.isFinite(parsed.retryAfterUntil)) {
      retryAfterUntil = parsed.retryAfterUntil;
    }
  } catch {
    deviceLinked = false;
  }

  if (retryAfterUntil !== null && retryAfterUntil > Date.now() && !deviceLinked) {
    return {
      ok: true,
      status: 'RATE_LIMITED',
      sessionId: FLEET_MASTER_SESSION_ID,
      reconciled: false,
    } as unknown as ReconcileSessionResult;
  }

  const restoreResult = await sessionSnapshotVaultService.restoreMasterIfCorrupted();
  if (restoreResult.ok && restoreResult.status === 'RESTORED_FROM_VAULT') {
    console.log('[ReconcileFleetSession] Restored master session from verified snapshot vault');
  }

  let authExists = false;
  try {
    await fs.access(authPath);
    authExists = true;
  } catch {
    authExists = false;
  }

  if (deviceLinked || authExists) {
    await promoteSimReadyState(FLEET_MASTER_SESSION_ID);
    await sessionSnapshotVaultService.snapshotVerifiedMaster().catch(() => undefined);
    return {
      ok: true,
      status: 'READY',
      sessionId: FLEET_MASTER_SESSION_ID,
      reconciled: true,
    };
  }

  return {
    ok: true,
    status: 'NEEDS_PAIRING',
    sessionId: FLEET_MASTER_SESSION_ID,
    reconciled: false,
  };
}
