// server/services/whatsapp/promoteSimReadyState.ts
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  canonicalizeMasterSessionId,
  getCanonicalMasterDigits,
  MASTER_SESSION_ID,
  maskSessionIdForLog,
} from './sessionIdCodec.fp.js';
import { clearPairingCooldown } from './pairingCooldown.fp.js';
import { emitFleetSocketEvent } from './fleet/fleetTelemetryBroadcaster.service.js';
import { snapshotSessionVault } from './sessionSnapshotVault.service.js';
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

  let previousDiskContent: string | null = null;
  let diskMutated = false;
  let dbMutated = false;
  const masterDigits = isMaster ? getCanonicalMasterDigits() : '';
  const statusPath = isMaster
    ? path.resolve(process.cwd(), 'data', 'device-status', `${masterDigits}.json`)
    : '';

  try {
    if (isMaster && statusPath) {
      previousDiskContent = await fs.readFile(statusPath, 'utf8').catch(() => null);
      await fs.mkdir(path.dirname(statusPath), { recursive: true });
      await fs.writeFile(
        statusPath,
        JSON.stringify(
          {
            phoneNumber: masterDigits,
            deviceLinked: true,
            status: 'READY',
            updatedAt,
            sessionId: MASTER_SESSION_ID,
          },
          null,
          2,
        ) + '\n',
        'utf8',
      );
      diskMutated = true;
    }

    await whatsAppFleetPersistenceService.recordLifecycleEvent({
      sessionId,
      simId,
      eventType: 'READY',
      state: 'READY',
      reason: undefined,
      metadata: { source: 'promoteSimReadyState', deviceLinked: true },
    });
    dbMutated = true;

    const sessionDir = path.resolve(process.cwd(), '.wwebjs_auth', `session-${simId}`);
    const backupsRoot = path.resolve(process.cwd(), '.wwebjs_auth_backups');
    const authExists = await fs
      .access(sessionDir)
      .then(() => true)
      .catch(() => false);
    if (authExists) {
      snapshotSessionVault(sessionDir, backupsRoot, isMaster ? 'master' : simId);
    }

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

    if (diskMutated && statusPath) {
      if (previousDiskContent !== null) {
        await fs.writeFile(statusPath, previousDiskContent, 'utf8').catch(() => undefined);
      } else {
        await fs.unlink(statusPath).catch(() => undefined);
      }
    }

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
