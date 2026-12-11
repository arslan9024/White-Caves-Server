import logger from '../../../utils/logger.js';
import type { WhatsAppMessage, WhatsAppBroadcastResult } from './whatsAppEngineTypes.js';
import { normalizeIncomingMessage, formatChatId, sanitizePhoneNumber } from './whatsAppMessageHelpers.js';
import { getSocketServer } from '../../socketServer.js';
import { isIsolatedWorkerMode, callWorkerRpc } from '../worker/lindaWorkerBridge.js';
import { validateWhatsAppRecipient } from './recipientValidator.fp.js';
import { promoteIceColdLeadOnReply } from './leadTierPromotion.js';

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
export async function requestPairingCodeCore(engine: any, phoneNumber: string): Promise<string> {
    if (engine.sessionActive && engine.clientAuthenticated) {
      throw new Error(`WhatsApp account ${engine.config.clientId} is already connected — no pairing needed.`);
    }
    if (isIsolatedWorkerMode()) {
      return await callWorkerRpc<string>('requestPairingCode', engine.config.clientId, {
        config: engine.config,
        phoneNumber,
      }, 45_000);
    }
    // If not initialized, or disconnected/logged out, initialize a clean linking client
    if (!engine.client && !engine.initPromise) {
      void engine.initialize().catch(() => {});
    }
    // Wait up to 25s for Puppeteer page + QR/Link screen before requesting pairing code
    for (let i = 0; i < 50 && (!engine.client?.pupPage || (!engine.qrCode && !engine.clientAuthenticated)); i++) {
      await new Promise((resolve: any) => setTimeout(resolve, 500));
    }
    if (engine.sessionActive && engine.clientAuthenticated) {
      throw new Error(`WhatsApp account ${engine.config.clientId} connected while waiting — no pairing needed.`);
    }
    const sanitizedNumber = sanitizePhoneNumber(phoneNumber);
    if (typeof engine.client?.requestPairingCode !== 'function') {
      throw new Error(
        `WhatsApp client for ${engine.config.clientId} is still initializing. Please retry in 3-5 seconds.`
      );
    }
    let code: string;
    try {
      code = await engine.client.requestPairingCode(sanitizedNumber, true);
    } catch (pairErr: any) {
      const errMsg = pairErr instanceof Error ? pairErr.message : String(pairErr);
      if (errMsg.includes('window.require is not a function')) {
        throw new Error(
          `Pairing code is unavailable on this WhatsApp Web build (window.require is not a function). Please scan the Live QR code instead.`
        );
      }
      // Check for rate-limiting by WhatsApp Web
      if (engine.client?.pupPage) {
        try {
          const pageRateLimited = await engine.client.pupPage.evaluate(() => {
            const text = document.body ? document.body.innerText : '';
            return text.includes('Too many attempts') || text.includes('try again later');
          });
          if (pageRateLimited) {
            throw new Error(
              `WhatsApp rate-limited pairing codes for +${sanitizedNumber} ("Too many attempts"). Scan the Live QR code instead or wait 15-30 minutes.`
            );
          }
        } catch (evalErr: any) {
          if (evalErr instanceof Error && evalErr.message.includes('Too many attempts')) throw evalErr;
        }
      }
      throw new Error(`WhatsApp pairing code request failed: ${errMsg}`);
    }
    if (!code || typeof code !== 'string') {
      throw new Error(`WhatsApp did not return a valid pairing code for +${sanitizedNumber}`);
    }
    console.log(`[WhatsAppEngine:${engine.config.clientId}] PAIRING CODE (+${sanitizedNumber}): ${code}`);
    return code;
  }
export async function sendMessageCore(engine: any, phoneNumber: string, message: string, options?: { isColdOutreach?: boolean }): Promise<string> {
    const clientDigits = String(engine?.config?.clientId ?? '').replace(/\D/g, '');
    if (options?.isColdOutreach && (clientDigits === '971505760056' || clientDigits.endsWith('505760056'))) {
      throw new Error('PRIMARY_MASTER_COLD_OUTREACH_BLOCKED: +971505760056 cannot be used for cold outreach');
    }
    if (isIsolatedWorkerMode()) {
      if (!engine.sessionActive) {
        throw new Error(`WhatsAppEngine(${engine.config.clientId}) session not active — call initialize() first`);
      }
      const messageId = await callWorkerRpc<string>('sendMessage', engine.config.clientId, {
        phoneNumber,
        message,
      }, 30_000);
      engine.messagesSent += 1;
      engine.emit('message_sent', { to: phoneNumber, message, messageId, timestamp: new Date() });
      return messageId;
    }
    if (!engine.sessionActive || !engine.client) {
      throw new Error(`WhatsAppEngine(${engine.config.clientId}) session not active — call initialize() first`);
    }
    let chatId = formatChatId(phoneNumber);
    if (options?.isColdOutreach) {
      const check = await validateWhatsAppRecipient(engine.client, phoneNumber);
      if (!check.valid) {
        throw new Error(`RECIPIENT_INVALID: ${check.reason ?? 'NOT_REGISTERED_ON_WHATSAPP'}`);
      }
      if (check.serializedId) chatId = check.serializedId;
    }
    const sent = await engine.client.sendMessage(chatId, message);
    const messageId: string = sent?.id?.id ?? `msg_${Date.now()}_${Math.random().toString(36).slice(2)}`;
    engine.messagesSent += 1;
    engine.emit('message_sent', { to: phoneNumber, message, messageId, timestamp: new Date() });
    console.log(`[WhatsAppEngine:${engine.config.clientId}] → to ${phoneNumber}: ${message.substring(0, 60)}`);
    return messageId;
  }
export async function broadcastMessageCore(engine: any, 
    phoneNumbers: string[],
    message: string
  ): Promise<WhatsAppBroadcastResult[]> {
    const results: WhatsAppBroadcastResult[] = [];
    for (const phone of phoneNumbers) {
      try {
        const id = await engine.sendMessage(phone, message);
        results.push({ phone, messageId: id });
        const delay = 2000 + Math.floor(Math.random() * 6000);
        await new Promise((r: any) => setTimeout(r, delay));
      } catch (err: any) {
        results.push({ phone, error: err instanceof Error ? err.message : String(err) });
      }
    }
    return results;
  }

