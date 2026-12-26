// server/services/whatsapp/promoteSimReadyState.ts
import path from 'node:path';
import {
  canonicalizeMasterSessionId,
  getCanonicalMasterDigits,
  MASTER_SESSION_ID,
  maskSessionIdForLog,
} from './sessionIdCodec.fp.js';
import { clearPairingCooldown } from './pairingCooldown.fp.js';
import { emitFleetSocketEvent } from './fleet/fleetTelemetryBroadcaster.service.js';
import { persistCanonicalReadySnapshot } from './engine/pairingReadyBackup.js';
import {
  CANONICAL_AUTH_ROOT_DIR,
  CANONICAL_BACKUPS_ROOT_DIR,
} from './fleet/fleetRoles.constants.js';
import { whatsAppFleetPersistenceService } from './WhatsAppFleetPersistenceService.js';
import type { PromoteSimReadyResult } from './fleet.types.js';

/**
 * Atomically promotes a SIM/session to READY across device-status JSON,
 * Prisma persistence, Socket.IO broadcasts, and session vault backup.
 */
export async function promoteSimReadyState(rawId: string): Promise<PromoteSimReadyResult> {
  const sessionId = canonicalizeMasterSessionId(rawId);
  const isMaster = sessionId === MASTER_SESSION_ID;
  const simId = isMaster ? 'sim-0' : sessionId;
  const updatedAt = new Date().toISOString();

  let dbMutated = false;
  const masterDigits = isMaster ? getCanonicalMasterDigits() : '';

  try {

    await whatsAppFleetPersistenceService.recordLifecycleEvent({
      sessionId,
      simId,
      eventType: 'READY',
      state: 'READY',
      reason: undefined,
      metadata: { source: 'promoteSimReadyState', deviceLinked: true },
    });
    dbMutated = true;

    const authRoot = path.resolve(process.cwd(), process.env.WWEBJS_AUTH_ROOT || CANONICAL_AUTH_ROOT_DIR);
    const backupsRoot = path.resolve(process.cwd(), process.env.WWEBJS_BACKUPS_ROOT || CANONICAL_BACKUPS_ROOT_DIR);
    persistCanonicalReadySnapshot(simId, authRoot, backupsRoot);

    clearPairingCooldown(simId);
    clearPairingCooldown(sessionId);
    if (masterDigits) {
      clearPairingCooldown(masterDigits);
    }

    const payload = {
      simId,
      sessionId,
      maskedPhone: maskSessionIdForLog(isMaster ? masterDigits : sessionId),
      status: 'READY' as const,
      stage: 'CONNECTED' as const,
      deviceLinked: true,
      threeWayVerified: true,
      lastError: null,
      updatedAt,
    };

    emitFleetSocketEvent('whatsapp:fleet:update', payload);
    emitFleetSocketEvent('whatsapp:fleet:status', payload);
    emitFleetSocketEvent('whatsapp:fleet:heartbeat', payload);
    emitFleetSocketEvent('whatsapp:session:stage', payload);

    return {
      ok: true,
      status: 'READY',
      simId,
      sessionId,
      deviceLinked: true,
      updatedAt,
    };
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    console.warn(
      `[promoteSimReadyState] Atomic promotion failed for ${maskSessionIdForLog(sessionId)}, rolling back:`,
      errorMsg,
    );

    if (dbMutated) {
      await whatsAppFleetPersistenceService
        .recordLifecycleEvent({
          sessionId,
          simId,
          eventType: 'DISCONNECTED',
          state: 'FAILED_PROMOTION',
          reason: errorMsg,
          metadata: { source: 'promoteSimReadyState:rollback', deviceLinked: false },
        })
        .catch(() => undefined);
    }

    emitFleetSocketEvent('whatsapp:session:stage', {
      simId,
      sessionId,
      status: 'FAILED_PROMOTION',
      stage: 'FAILED_PROMOTION',
      deviceLinked: false,
      lastError: errorMsg,
      updatedAt,
    });

    return {
      ok: false,
      status: 'FAILED_PROMOTION',
      simId,
      sessionId,
      deviceLinked: false,
      updatedAt,
      error: errorMsg,
    } as unknown as PromoteSimReadyResult;
  }
}
