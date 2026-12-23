// whatsAppConversations.helper.ts — Conversation & history queries for WhatsAppEngine (12-Way AEG-042)
import { type WhatsAppChatSummary, type WhatsAppMessage } from './whatsAppEngineTypes.js';
import { formatChatId, normalizeIncomingMessage } from './whatsAppMessageHelpers.js';
import { isIsolatedWorkerMode, callWorkerRpc } from '../worker/lindaWorkerBridge.js';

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
