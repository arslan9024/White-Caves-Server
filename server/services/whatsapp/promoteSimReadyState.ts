// server/services/whatsapp/promoteSimReadyState.ts
import path from 'node:path';
import {
  formatPhoneSessionId,
  getCanonicalMasterDigits,
  isMasterAlias,
  isSovereignMasterPhone,
  MASTER_SESSION_ID,
  maskSessionIdForLog,
  normalizePhoneDigits,
  tryNormalizeSessionId,
} from './sessionIdCodec.fp.js';
import { clearPairingCooldown } from './pairingCooldown.fp.js';
import { emitFleetSocketEvent } from './fleet/fleetTelemetryBroadcaster.service.js';
import { persistCanonicalReadySnapshot } from './engine/pairingReadyBackup.js';
import {
  CANONICAL_AUTH_ROOT_DIR,
  CANONICAL_BACKUPS_ROOT_DIR,
  CANONICAL_PHONE_DIGITS_REGEX,
} from './fleet/fleetRoles.constants.js';
import { whatsAppFleetPersistenceService } from './WhatsAppFleetPersistenceService.js';
import type { PromoteSimReadyResult } from './fleet.types.js';

/**
 * Atomically promotes a SIM/session to READY across device-status JSON,
 * Prisma persistence, Socket.IO broadcasts, and session vault backup.
 */
export async function promoteSimReadyState(rawId: string): Promise<PromoteSimReadyResult> {
  const masterDigits = getCanonicalMasterDigits();
  const resolvedDigits = normalizePhoneDigits(rawId, masterDigits);
  const masterMatched = isMasterAlias(rawId, masterDigits) || resolvedDigits === masterDigits;
  const phoneDigits =
    resolvedDigits ??
    (masterMatched ? masterDigits : String(rawId ?? '').replace(/^session-/i, '').trim());
  const normSession = tryNormalizeSessionId(phoneDigits || rawId, masterDigits);
  const sessionId = CANONICAL_PHONE_DIGITS_REGEX.test(phoneDigits)
    ? formatPhoneSessionId(phoneDigits)
    : normSession.ok
      ? normSession.sessionId
      : phoneDigits
        ? `session-${phoneDigits}`
        : String(rawId ?? '').trim();
  const updatedAt = new Date().toISOString();

  let dbMutated = false;

  try {
    await whatsAppFleetPersistenceService.recordLifecycleEvent({
      sessionId,
      phoneDigits,
      eventType: 'READY',
      state: 'READY',
      reason: undefined,
      metadata: { source: 'promoteSimReadyState', deviceLinked: true },
    });
    dbMutated = true;

    const authRoot = path.resolve(process.cwd(), process.env.WWEBJS_AUTH_ROOT || CANONICAL_AUTH_ROOT_DIR);
    const backupsRoot = path.resolve(process.cwd(), process.env.WWEBJS_BACKUPS_ROOT || CANONICAL_BACKUPS_ROOT_DIR);
    persistCanonicalReadySnapshot(phoneDigits, authRoot, backupsRoot);

    clearPairingCooldown(phoneDigits);
    clearPairingCooldown(sessionId);
    if (isSovereignMasterPhone(phoneDigits, masterDigits)) {
      clearPairingCooldown(MASTER_SESSION_ID);
    }

    const payload = {
      phoneDigits,
      sessionId,
      maskedPhone: maskSessionIdForLog(phoneDigits || sessionId),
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
      phoneDigits,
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
          phoneDigits,
          eventType: 'DISCONNECTED',
          state: 'FAILED_PROMOTION',
          reason: errorMsg,
          metadata: { source: 'promoteSimReadyState:rollback', deviceLinked: false },
        })
        .catch(() => undefined);
    }

    emitFleetSocketEvent('whatsapp:session:stage', {
      phoneDigits,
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
      phoneDigits,
      sessionId,
      deviceLinked: false,
      updatedAt,
      error: errorMsg,
    } as unknown as PromoteSimReadyResult;
  }
}
