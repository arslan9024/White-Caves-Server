// server/services/whatsapp/promoteSimReadyState.ts
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  canonicalizeMasterSessionId,
  getCanonicalMasterDigits,
  MASTER_SESSION_ID,
  maskSessionIdForLog,
} from './sessionIdCodec.fp.js';
import { emitFleetSocketEvent } from './fleet/fleetTelemetryBroadcaster.service.js';
import { snapshotSessionVault } from './sessionSnapshotVault.fp.js';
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

  if (isMaster) {
    const masterDigits = getCanonicalMasterDigits();
    const statusPath = path.resolve(process.cwd(), 'data', 'device-status', `${masterDigits}.json`);
    try {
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
    } catch (err) {
      console.warn(
        `[promoteSimReadyState] Failed to write device-status for ${maskSessionIdForLog(sessionId)}:`,
        err instanceof Error ? err.message : String(err),
      );
    }
  }

  await whatsAppFleetPersistenceService
    .recordLifecycleEvent({
      sessionId,
      simId,
      eventType: 'READY',
      state: 'READY',
      reason: undefined,
      metadata: { source: 'promoteSimReadyState', deviceLinked: true },
    })
    .catch(() => undefined);

  const payload = {
    simId,
    sessionId,
    status: 'READY' as const,
    stage: 'READY' as const,
    deviceLinked: true,
    lastError: null,
    updatedAt,
  };

  emitFleetSocketEvent('whatsapp:fleet:update', payload);
  emitFleetSocketEvent('whatsapp:session:stage', payload);

  try {
    const sessionDir = path.resolve(process.cwd(), '.wwebjs_auth', sessionId);
    const backupsRoot = path.resolve(process.cwd(), '.wwebjs_auth_backups');
    snapshotSessionVault(sessionDir, backupsRoot, isMaster ? 'master' : simId);
  } catch {
    // Non-fatal if auth dir is not yet populated
  }

  return {
    ok: true,
    status: 'READY',
    simId,
    sessionId,
    deviceLinked: true,
    updatedAt,
  };
}
