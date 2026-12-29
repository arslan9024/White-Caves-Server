import { WhatsAppEngineStatus } from './whatsAppEngineTypes.js';
import { isIsolatedWorkerMode, callWorkerRpc, type WorkerEngineSnapshot } from '../worker/lindaWorkerBridge.js';
import { getSocketServer } from '../../socketServer.js';
import { fleetStateBroadcaster } from '../fleetStateBroadcaster.service.js';
import { campaignTelemetryCollector } from '../campaignTelemetryCollector.service.js';
import { isDncOptOutKeyword } from '../campaignGuardrails.fp.js';
import { whatsAppFleetPersistenceService } from '../WhatsAppFleetPersistenceService.js';
import { maskSessionIdForLog, normalizePhoneDigits } from '../sessionIdCodec.fp.js';
import { SOVEREIGN_MASTER_PHONE_E164 } from '../fleet/fleetRoles.constants.js';

export { getConversationsHelper, getConversationHistoryHelper } from './whatsAppConversations.helper.js';
export async function disconnectHelper(engine: any): Promise<void> {
    engine.isShuttingDown = true;
    engine.stopWatchdog();
    if (engine.reconnectTimer) {
      clearTimeout(engine.reconnectTimer);
      engine.reconnectTimer = null;
    }
    if (isIsolatedWorkerMode()) {
      const snap = await callWorkerRpc<WorkerEngineSnapshot>('disconnect', engine.config.clientId, {}, 15_000).catch(
        () => null
      );
      if (snap) engine.applyWorkerSnapshot(snap);
      else {
        engine.setStatus(WhatsAppEngineStatus.DISCONNECTED);
        engine.sessionActive = false;
        engine.clientAuthenticated = false;
        engine.qrCode = null;
      }
      void whatsAppFleetPersistenceService.recordLifecycleEvent({
        sessionId: engine.config.clientId,
        phoneDigits: normalizePhoneDigits(String(engine.config.clientId ?? '')) ?? engine.config.clientId,
        eventType: 'DISCONNECT',
        state: WhatsAppEngineStatus.DISCONNECTED,
        authDirPath: engine.config?.sessionPath ?? '',
        reason: 'manual',
      }).catch(() => undefined);
      return;
    }
    try {
      if (engine.client) {
        const activeClient = engine.client;
        engine.client = null;
        await Promise.race([
          activeClient.destroy(),
          new Promise<void>((resolve: any) => setTimeout(resolve, 8_000)),
        ]);
      }
    } catch (err: any) {
      console.warn(`[WhatsAppEngine:${maskSessionIdForLog(engine.config.clientId)}] Error during destroy:`, err);
    }
    engine.setStatus(WhatsAppEngineStatus.DISCONNECTED);
    engine.sessionActive = false;
    engine.clientAuthenticated = false;
    engine.qrCode = null;
    engine.emit('disconnected', 'manual');
    void whatsAppFleetPersistenceService.recordLifecycleEvent({
      sessionId: engine.config.clientId,
      phoneDigits: normalizePhoneDigits(String(engine.config.clientId ?? '')) ?? engine.config.clientId,
      eventType: 'DISCONNECT',
      state: WhatsAppEngineStatus.DISCONNECTED,
      authDirPath: engine.config?.sessionPath ?? '',
      reason: 'manual',
    }).catch(() => undefined);
    console.log(`[WhatsAppEngine:${maskSessionIdForLog(engine.config.clientId)}] Client disconnected`);
  }
export function setStatusHelper(engine: any, newStatus: WhatsAppEngineStatus): void {
    if (engine.status !== newStatus) {
      console.log(`[WhatsAppEngine:${maskSessionIdForLog(engine.config.clientId)}] Status: ${engine.status} → ${newStatus}`);
      engine.status = newStatus;
      engine.emit('status_changed', newStatus);

      if (
        newStatus === WhatsAppEngineStatus.AUTHENTICATING ||
        newStatus === WhatsAppEngineStatus.READY
      ) {
        const eventType =
          newStatus === WhatsAppEngineStatus.AUTHENTICATING ? 'BOOT' : 'READY';
        void whatsAppFleetPersistenceService.recordLifecycleEvent({
          sessionId: engine.config.clientId,
          phoneDigits: normalizePhoneDigits(String(engine.config.clientId ?? '')) ?? engine.config.clientId,
          eventType,
          state: newStatus,
          authDirPath: engine.config?.sessionPath ?? '',
          reconnectAttempts: engine.reconnectAttempts,
        }).catch(() => undefined);
      }

      // Push real-time connection state change to all CRM frontends
      try {
        const isConn = newStatus === WhatsAppEngineStatus.READY && engine.sessionActive;
        campaignTelemetryCollector.setWhatsappConnected(isConn);
        const normalizedStatus =
          newStatus === WhatsAppEngineStatus.READY
            ? 'connected'
            : newStatus === WhatsAppEngineStatus.RECONNECTING
              ? 'reconnecting'
              : newStatus === WhatsAppEngineStatus.ERROR
                ? 'error'
                : 'disconnected';

        getSocketServer()?.emitLindaConnectionState({
          account: engine.config.clientId || SOVEREIGN_MASTER_PHONE_E164,
          status: normalizedStatus,
          isConnected: isConn,
          timestamp: Date.now(),
        });
        fleetStateBroadcaster.broadcastSnapshot(`status:${newStatus}`);
      } catch (err: any) {
        console.warn(`[WhatsAppEngine:${maskSessionIdForLog(engine.config.clientId)}] Socket broadcast omitted:`, err);
      }
    }
  }

export function handleInboundDncSuppressionHelper(
  engine: any,
  fromPhone: string,
  messageBody: string
): { suppressed: boolean; keywordMatched: boolean } {
  if (!isDncOptOutKeyword(messageBody)) {
    return { suppressed: false, keywordMatched: false };
  }
  engine?.emit?.('dnc_opt_out', { fromPhone, messageBody, timestamp: Date.now() });
  return { suppressed: true, keywordMatched: true };
}

/**
 * Waits until the WhatsApp engine reaches READY/connected state or times out.
 */
export async function waitUntilConnectedHelper(
  engine: any,
  timeoutMs = 15_000,
  pollIntervalMs = 250
): Promise<boolean> {
  if (!engine) return false;
  if (typeof engine.isConnected === 'function' && engine.isConnected()) return true;
  if (engine.status === WhatsAppEngineStatus.READY && engine.sessionActive) return true;

  const deadline = Date.now() + Math.max(250, timeoutMs);
  while (Date.now() < deadline) {
    await new Promise((resolve: any) => setTimeout(resolve, pollIntervalMs));
    if (typeof engine.isConnected === 'function' && engine.isConnected()) return true;
    if (engine.status === WhatsAppEngineStatus.READY && engine.sessionActive) return true;
  }
  return false;
}
