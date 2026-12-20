import { WhatsAppEngineStatus, type WhatsAppChatSummary, type WhatsAppMessage } from './whatsAppEngineTypes.js';
import { formatChatId, normalizeIncomingMessage } from './whatsAppMessageHelpers.js';
import { isIsolatedWorkerMode, callWorkerRpc, type WorkerEngineSnapshot } from '../worker/lindaWorkerBridge.js';
import { getSocketServer } from '../../socketServer.js';
import { fleetStateBroadcaster } from '../fleetStateBroadcaster.service.js';
import { campaignTelemetryCollector } from '../campaignTelemetryCollector.service.js';
import { isDncOptOutKeyword } from '../campaignGuardrails.fp.js';
import { whatsAppFleetPersistenceService } from '../WhatsAppFleetPersistenceService.js';
import { maskSessionIdForLog } from '../sessionIdCodec.fp.js';

export async function getConversationsHelper(engine: any): Promise<WhatsAppChatSummary[]> {
    if (isIsolatedWorkerMode()) {
      if (!engine.sessionActive) return [];
      return await callWorkerRpc<WhatsAppChatSummary[]>('getConversations', engine.config.clientId, {}, 30_000);
    }
    if (!engine.sessionActive || !engine.client) return [];
    const chats = await engine.client.getChats();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return chats.slice(0, 50).map((c: Record<string, any>) => ({
      id: c.id?._serialized ?? String(c.id),
      name: c.name ?? c.id?._serialized ?? 'Unknown',
      unreadCount: c.unreadCount ?? 0,
      lastMessage: c.lastMessage?.body,
    }));
  }

export async function getConversationHistoryHelper(engine: any, phoneNumber: string, limit = 50): Promise<WhatsAppMessage[]> {
    if (isIsolatedWorkerMode()) {
      if (!engine.sessionActive) return [];
      return await callWorkerRpc<WhatsAppMessage[]>(
        'getConversationHistory',
        engine.config.clientId,
        { phoneNumber, limit },
        30_000
      );
    }
    if (!engine.sessionActive || !engine.client) return [];
    const digits = String(phoneNumber || '').replace(/\D/g, '');
    const tail9 = digits.slice(-9);
    const chatId = formatChatId(phoneNumber);
    let chat: any = null;
    try {
      chat = await engine.client.getChatById(chatId);
    } catch {
      try {
        const numberId = await engine.client.getNumberId(digits);
        if (numberId?._serialized) {
          chat = await engine.client.getChatById(numberId._serialized);
        }
      } catch {
        // fallback to getChats()
      }
      if (!chat) {
        const chats = await engine.client.getChats();
        chat = chats.find((c: any) => {
          const ser = String(c?.id?._serialized || '');
          const user = String(c?.id?.user || '');
          return (tail9 && (ser.includes(tail9) || user.includes(tail9))) || ser === chatId;
        });
      }
    }
    if (!chat) return [];
    const messages = await chat.fetchMessages({ limit });
    return messages.map((m: unknown): WhatsAppMessage => normalizeIncomingMessage(m));
  }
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
        simId: engine.config.clientId,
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
      simId: engine.config.clientId,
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
          simId: engine.config.clientId,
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
          account: engine.config.clientId || '+971505760056',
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
