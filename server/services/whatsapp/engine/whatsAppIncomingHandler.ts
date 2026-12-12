import { normalizeIncomingMessage } from './whatsAppMessageHelpers.js';
import { getSocketServer } from '../../socketServer.js';
import { promoteIceColdLeadOnReply } from './leadTierPromotion.js';

export { requestPairingCodeCore } from './whatsAppPairingCore.js';
export { sendMessageCore, broadcastMessageCore } from './whatsAppOutboundCore.js';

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
    void promoteIceColdLeadOnReply(wrapped.senderPhone || wrapped.from);
    console.log(`[WhatsAppEngine:${engine.config.clientId}] ← from ${wrapped.from}: ${wrapped.body.substring(0, 60)}`);
  } catch (error: any) {
    console.error(`[WhatsAppEngine:${engine.config.clientId}] Error handling incoming message:`, error);
  }
}
