import { normalizeIncomingMessage } from './whatsAppMessageHelpers.js';
import { maskSessionIdForLog } from '../sessionIdCodec.fp.js';
import { getSocketServer } from '../../socketServer.js';
import { promoteIceColdLeadOnReply } from './leadTierPromotion.js';

export { requestPairingCodeCore } from './whatsAppPairingCore.js';
export { sendMessageCore, broadcastMessageCore } from './whatsAppOutboundCore.js';

const humanTakeoverTimestamps = new Map<string, number>();

export function getLastHumanReplyAtMs(phone: string): number | undefined {
  const digits = String(phone || '').replace(/\D/g, '');
  return digits ? humanTakeoverTimestamps.get(digits) : undefined;
}

export function recordHumanTakeoverReply(phone: string, atMs: number = Date.now()): void {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits) {
    humanTakeoverTimestamps.set(digits, atMs);
  }
}

export async function handleIncomingMessageCore(engine: any, message: unknown): Promise<void> {
  try {
    const wrapped = normalizeIncomingMessage(message);
    try {
      const contact = await (message as { getContact?: () => Promise<{ number?: string }> }).getContact?.();
      if (contact?.number) wrapped.senderPhone = contact.number;
    } catch {
      // contact lookup is best-effort
    }
    if (engine.messageQueue.length >= 500) {
      engine.messageQueue.shift();
    }
    engine.messageQueue.push(wrapped);
    engine.messagesReceived += 1;
    engine.emit('message', wrapped);
    getSocketServer()?.emitLindaMessage(wrapped);
    if (wrapped.isFromMe) {
      recordHumanTakeoverReply(wrapped.to || wrapped.senderPhone || wrapped.from);
    } else {
      void promoteIceColdLeadOnReply(wrapped.senderPhone || wrapped.from);
    }
    console.log(`[WhatsAppEngine:${maskSessionIdForLog(engine.config.clientId)}] ← from ${maskSessionIdForLog(wrapped.from)}: ${wrapped.body.substring(0, 60)}`);
  } catch (error: any) {
    console.error(`[WhatsAppEngine:${maskSessionIdForLog(engine.config.clientId)}] Error handling incoming message:`, error);
  }
}
