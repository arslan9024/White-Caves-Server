/**
 * masterInboxBridge.service.ts — OOP Master Account Bridge (AEG-046)
 * Binds to the active whatsapp-web.js LocalAuth client without spawning duplicate browsers.
 */
import pkg from 'whatsapp-web.js';
import { getAllWhatsAppEngines } from './engine/whatsAppEngineRegistry.js';

const { MessageMedia } = pkg;
import { callWorkerRpc, isIsolatedWorkerMode } from './worker/lindaWorkerBridge.js';
import { getSocketServer } from '../socketServer.js';
import {
  maskOutboundPrivacyFields,
  normalizeJid,
  normalizeRawChat,
  normalizeRawMessage,
  type NormalizedWhatsAppChat,
  type NormalizedWhatsAppMessage,
} from './whatsappMessageCodec.fp.js';
import { FLEET_MASTER_PHONE_DIGITS } from './fleet.constants.js';

export interface MasterSessionStatus {
  connectionState: 'CONNECTED' | 'QR_REQUIRED' | 'SYNCING' | 'DISCONNECTED';
  phoneNumber: string | null;
  pushname: string | null;
  platform: string | null;
  qrCode: string | null;
}

export class MasterInboxBridgeService {
  private boundClientIds = new Set<string>();

  private isEngineConnected(e: Record<string, unknown> | null): boolean {
    if (!e) return false;
    if (typeof e.isConnected === 'function' && (e.isConnected as () => boolean)()) return true;
    const status = String(e.status ?? '').toLowerCase();
    return Boolean(e.isReady === true || status === 'ready' || status === 'connected');
  }

  private getActiveEngine(): Record<string, unknown> | null {
    const engines = getAllWhatsAppEngines() as unknown as Array<Record<string, unknown>>;
    if (engines.length === 0) return null;
    const connected = engines.filter((e) => this.isEngineConnected(e));
    const master0505 = connected.find((e) => {
      const cid =
        typeof e.getClientId === 'function'
          ? String((e.getClientId as () => string)())
          : String(e.clientId ?? '');
      return cid.includes(FLEET_MASTER_PHONE_DIGITS) || cid.includes('0505760056');
    });
    return master0505 ?? connected[0] ?? engines[0];
  }

  private getClient(): Record<string, unknown> | null {
    const engine = this.getActiveEngine();
    if (!engine || !this.isEngineConnected(engine)) return null;
    const client = (engine.client as Record<string, unknown> | undefined) ?? null;
    if (client && typeof engine.clientId === 'string' && !this.boundClientIds.has(engine.clientId)) {
      this.attachSocketListeners(engine.clientId, client);
    }
    return client;
  }

  private attachSocketListeners(clientId: string, client: Record<string, unknown>): void {
    if (typeof client.on !== 'function') return;
    this.boundClientIds.add(clientId);
    const typedClient = client as { on: (event: string, cb: (...args: unknown[]) => void) => void };

    typedClient.on('message_create', async (rawMsg: unknown) => {
      const msg = rawMsg as Record<string, unknown>;
      let quoted: Record<string, unknown> | null = null;
      if (msg.hasQuotedMsg && typeof msg.getQuotedMessage === 'function') {
        quoted = await (
          msg as { getQuotedMessage: () => Promise<Record<string, unknown>> }
        )
          .getQuotedMessage()
          .catch(() => null);
      }
      const normalized = normalizeRawMessage(msg, quoted);
      this.emitToMasterRoom('inbox2:message:new', normalized);
    });

    typedClient.on('message_ack', (rawMsg: unknown, ack: unknown) => {
      const msg = rawMsg as Record<string, unknown>;
      const normalized = normalizeRawMessage({ ...msg, ack: typeof ack === 'number' ? ack : 0 });
      this.emitToMasterRoom('inbox2:message:ack', {
        id: normalized.id,
        chatId: normalized.chatId,
        ack: normalized.ack,
        ackLabel: normalized.ackLabel,
      });
    });
  }

  private emitToMasterRoom(event: string, payload: unknown): void {
    const sock = getSocketServer() as unknown as { io?: { emit: (ev: string, data: unknown) => void } } | null;
    sock?.io?.emit(event, payload);
  }

  public async getStatus(): Promise<MasterSessionStatus> {
    const engine = this.getActiveEngine();
    const isReady = this.isEngineConnected(engine);
    if (!isReady && process.env.LINDA_WORKER_PROCESS !== '1' && isIsolatedWorkerMode()) {
      return await callWorkerRpc<MasterSessionStatus>('master_status', '');
    }
    const client = this.getClient();
    const info = (client?.info as Record<string, unknown> | undefined) ?? {};
    const wid = (info.wid as Record<string, unknown> | undefined) ?? {};
    const qrCode = typeof engine?.qrCode === 'string' ? engine.qrCode : null;

    return {
      connectionState: isReady ? 'CONNECTED' : qrCode ? 'QR_REQUIRED' : 'DISCONNECTED',
      phoneNumber: wid.user ? `+${String(wid.user)}` : null,
      pushname: info.pushname ? String(info.pushname) : null,
      platform: info.platform ? String(info.platform) : null,
      qrCode,
    };
  }

  public async syncMasterChats(limit?: number): Promise<NormalizedWhatsAppChat[]> {
    const client = this.getClient();
    if (!client || typeof client.getChats !== 'function') {
      if (process.env.LINDA_WORKER_PROCESS !== '1' && isIsolatedWorkerMode()) {
        return await callWorkerRpc<NormalizedWhatsAppChat[]>('master_chats', '', {
          limit: limit ?? 500,
        });
      }
      return [];
    }
    const chats = await (
      client as { getChats: () => Promise<Array<Record<string, unknown>>> }
    ).getChats();
    const sorted = chats
      .map((c) => normalizeRawChat(c))
      .sort((a, b) => b.timestamp - a.timestamp);
    return typeof limit === 'number' && limit > 0 ? sorted.slice(0, limit) : sorted;
  }

  public async syncChatMessages(chatId: string, limit = 50): Promise<NormalizedWhatsAppMessage[]> {
    const client = this.getClient();
    if (!client || typeof client.getChatById !== 'function') {
      if (process.env.LINDA_WORKER_PROCESS !== '1' && isIsolatedWorkerMode()) {
        return await callWorkerRpc<NormalizedWhatsAppMessage[]>('master_messages', '', {
          chatId,
          limit,
        });
      }
      return [];
    }
    const chat = await (
      client as { getChatById: (id: string) => Promise<Record<string, unknown> | null> }
    ).getChatById(normalizeJid(chatId));
    if (!chat || typeof chat.fetchMessages !== 'function') return [];
    if (typeof chat.sendSeen === 'function') {
      void (chat as { sendSeen: () => Promise<unknown> }).sendSeen().catch(() => {});
    }
    const messages = await (
      chat as { fetchMessages: (opts: { limit: number }) => Promise<Array<Record<string, unknown>>> }
    ).fetchMessages({
      limit,
    });
    return messages.map((m) => normalizeRawMessage(m));
  }

  public async sendMessage(input: {
    chatId: string;
    body?: string;
    quotedMessageId?: string;
    mediaBase64?: string;
    mediaMimetype?: string;
    mediaFilename?: string;
  }): Promise<NormalizedWhatsAppMessage> {
    const client = this.getClient();
    if (!client || typeof client.sendMessage !== 'function') {
      if (process.env.LINDA_WORKER_PROCESS !== '1' && isIsolatedWorkerMode()) {
        return await callWorkerRpc<NormalizedWhatsAppMessage>('master_send', '', input);
      }
      throw new Error('LocalAuth Master client is not connected');
    }
    const targetJid = normalizeJid(input.chatId);
    const safeBody = input.body ? maskOutboundPrivacyFields(input.body) : '';
    const options: Record<string, unknown> = {};
    if (input.quotedMessageId) {
      options.quotedMessageId = input.quotedMessageId;
    }

    if (input.mediaBase64 && input.mediaMimetype) {
      const cleanBase64 = input.mediaBase64.replace(/^data:[^;]+;base64,/, '');
      const media = new MessageMedia(input.mediaMimetype, cleanBase64, input.mediaFilename);
      if (safeBody) {
        options.caption = safeBody;
      }
      if (input.mediaMimetype.startsWith('audio/')) {
        options.sendAudioAsVoice = true;
      }
      const sent = await (
        client as {
          sendMessage: (
            to: string,
            content: unknown,
            opts?: Record<string, unknown>
          ) => Promise<Record<string, unknown>>;
        }
      ).sendMessage(targetJid, media, options);
      return normalizeRawMessage(sent);
    }

    const sent = await (
      client as {
        sendMessage: (to: string, content: string, opts?: Record<string, unknown>) => Promise<Record<string, unknown>>;
      }
    ).sendMessage(targetJid, safeBody, options);
    return normalizeRawMessage(sent);
  }

  public async reactToMessage(input: {
    messageId: string;
    emoji: string;
  }): Promise<{ messageId: string; emoji: string }> {
    const client = this.getClient();
    if (!client || typeof client.getMessageById !== 'function') {
      if (process.env.LINDA_WORKER_PROCESS !== '1' && isIsolatedWorkerMode()) {
        return await callWorkerRpc<{ messageId: string; emoji: string }>('master_react', '', input);
      }
      throw new Error('LocalAuth Master client is not connected');
    }
    const msg = await (
      client as { getMessageById: (id: string) => Promise<Record<string, unknown> | null> }
    ).getMessageById(input.messageId);
    if (!msg || typeof msg.react !== 'function') {
      throw new Error('Message not found or does not support reactions');
    }
    await (msg as { react: (emoji: string) => Promise<void> }).react(input.emoji);
    return { messageId: input.messageId, emoji: input.emoji };
  }

  public async downloadMedia(
    messageId: string,
  ): Promise<{ mimetype: string; data: Buffer; filename: string | null } | null> {
    const client = this.getClient();
    if (!client || typeof client.getMessageById !== 'function') return null;
    const msg = await (
      client as { getMessageById: (id: string) => Promise<Record<string, unknown> | null> }
    ).getMessageById(messageId);
    if (!msg || !msg.hasMedia || typeof msg.downloadMedia !== 'function') return null;
    const media = await (
      msg as { downloadMedia: () => Promise<{ mimetype: string; data: string; filename?: string } | null> }
    ).downloadMedia();
    if (!media?.data) return null;
    return {
      mimetype: media.mimetype || 'application/octet-stream',
      data: Buffer.from(media.data, 'base64'),
      filename: media.filename ?? null,
    };
  }
}

export const masterInboxBridge = new MasterInboxBridgeService();
