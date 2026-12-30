/**
 * @file server/services/whatsapp/adapters/BaileysSupervisor.ts
 * @description Pure WebSocket WhatsApp transport adapter powered by @whiskeysockets/baileys.
 * Implements IWhatsAppTransportAdapter for low-RAM canary SIMs (~45-100 MB total for 5 SIMs).
 * @governance AEG-042 (< 350 lines), AEG-046 (OOP Adapter)
 */

import * as path from 'node:path';
import makeWASocket, {
  DisconnectReason,
  useMultiFileAuthState,
  type WASocket,
} from '@whiskeysockets/baileys';
import {
  BAILEYS_AUTH_DIR_NAME,
  BAILEYS_DEFAULT_JID_SUFFIX,
  BAILEYS_DISCONNECT_REASON_CLOSED,
  BAILEYS_DISCONNECT_REASON_INIT,
  BAILEYS_DISCONNECT_REASON_LOGGED_OUT,
  BAILEYS_SUPERVISOR_NAME,
} from './baileysSupervisor.constants.js';
import type {
  IWhatsAppTransportAdapter,
  WhatsAppTransportHealth,
  WhatsAppTransportStatus,
} from './IWhatsAppTransportAdapter.js';
import { emitFleetSocketEvent } from '../fleet/fleetTelemetryBroadcaster.service.js';

interface BaileysSessionEntry {
  socket: WASocket;
  status: WhatsAppTransportStatus;
  lastHeartbeatAt: string | null;
  restartCount: number;
  lastDisconnectReason: string | null;
}

function toWhatsappJid(recipient: string): string {
  const trimmed = recipient.trim();
  if (trimmed.includes('@')) return trimmed;
  return `${trimmed.replace(/\D/g, '')}${BAILEYS_DEFAULT_JID_SUFFIX}`;
}

export class BaileysSupervisor implements IWhatsAppTransportAdapter {
  public readonly transportType = 'BAILEYS' as const;
  public readonly supervisorName = BAILEYS_SUPERVISOR_NAME;

  private readonly sessions = new Map<string, BaileysSessionEntry>();
  private readonly reconnectTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly statusListeners = new Map<string, Set<(status: WhatsAppTransportStatus, qr?: string) => void>>();
  private readonly authRootDir: string;

  public constructor(authRootDir?: string) {
    this.authRootDir = authRootDir ?? path.resolve(process.cwd(), BAILEYS_AUTH_DIR_NAME);
  }

  public onStatusChange(
    clientId: string,
    listener: (status: WhatsAppTransportStatus, qr?: string) => void,
  ): () => void {
    let set = this.statusListeners.get(clientId);
    if (!set) {
      set = new Set();
      this.statusListeners.set(clientId, set);
    }
    set.add(listener);
    return () => {
      set?.delete(listener);
    };
  }

  private notifyStatus(clientId: string, status: WhatsAppTransportStatus, qr?: string): void {
    const listeners = this.statusListeners.get(clientId);
    if (!listeners) return;
    for (const listener of listeners) {
      listener(status, qr);
    }
  }

  public async initialize(clientId: string): Promise<void> {
    const existing = this.sessions.get(clientId);
    if (existing && (existing.status === 'READY' || existing.status === 'INITIALIZING')) {
      return;
    }

    const authDir = path.join(this.authRootDir, clientId);
    const { state, saveCreds } = await useMultiFileAuthState(authDir);
    const socket = makeWASocket({
      auth: state,
      printQRInTerminal: false,
    });

    const entry: BaileysSessionEntry = {
      socket,
      status: 'INITIALIZING',
      lastHeartbeatAt: null,
      restartCount: existing ? existing.restartCount + 1 : 0,
      lastDisconnectReason: null,
    };
    this.sessions.set(clientId, entry);

    socket.ev.on('creds.update', () => {
      void saveCreds();
    });

    socket.ev.on('connection.update', (update) => {
      const { connection, lastDisconnect, qr } = update;
      if (qr) {
        entry.status = 'NEEDS_PAIRING';
        this.notifyStatus(clientId, 'NEEDS_PAIRING', qr);
        emitFleetSocketEvent('whatsapp:fleet:status', {
          phoneDigits: clientId,
          status: 'NEEDS_PAIRING',
          qr,
          timestamp: new Date().toISOString(),
        });
      }
      if (connection === 'open') {
        const pendingTimer = this.reconnectTimers.get(clientId);
        if (pendingTimer) {
          clearTimeout(pendingTimer);
          this.reconnectTimers.delete(clientId);
        }
        entry.status = 'READY';
        entry.lastHeartbeatAt = new Date().toISOString();
        entry.lastDisconnectReason = null;
        this.notifyStatus(clientId, 'READY');
        emitFleetSocketEvent('whatsapp:fleet:status', {
          phoneDigits: clientId,
          status: 'READY',
          timestamp: entry.lastHeartbeatAt,
        });
      } else if (connection === 'close') {
        const statusCode = (lastDisconnect?.error as { output?: { statusCode?: number } } | undefined)
          ?.output?.statusCode;
        const loggedOut = statusCode === DisconnectReason.loggedOut;
        entry.status = loggedOut ? 'NEEDS_PAIRING' : 'DISCONNECTED';
        entry.lastDisconnectReason = loggedOut
          ? BAILEYS_DISCONNECT_REASON_LOGGED_OUT
          : BAILEYS_DISCONNECT_REASON_CLOSED;
        this.notifyStatus(clientId, entry.status);
        emitFleetSocketEvent('whatsapp:fleet:status', {
          phoneDigits: clientId,
          status: entry.status,
          timestamp: new Date().toISOString(),
        });
        if (!loggedOut && !this.reconnectTimers.has(clientId)) {
          const delayMs = Math.min(30_000, 2_000 * Math.pow(2, Math.min(entry.restartCount, 4)));
          const timer = setTimeout(() => {
            this.reconnectTimers.delete(clientId);
            void this.initialize(clientId);
          }, delayMs);
          this.reconnectTimers.set(clientId, timer);
        }
      }
    });
  }

  public async disconnect(clientId: string): Promise<void> {
    const pendingTimer = this.reconnectTimers.get(clientId);
    if (pendingTimer) {
      clearTimeout(pendingTimer);
      this.reconnectTimers.delete(clientId);
    }
    const entry = this.sessions.get(clientId);
    if (!entry) return;
    entry.socket.end(undefined);
    entry.status = 'DISCONNECTED';
    entry.lastDisconnectReason = BAILEYS_DISCONNECT_REASON_CLOSED;
    this.sessions.delete(clientId);
  }

  public async sendMessage(
    clientId: string,
    recipient: string,
    text: string,
  ): Promise<{ messageId: string }> {
    const entry = this.sessions.get(clientId);
    if (!entry || entry.status !== 'READY') {
      throw new Error(`Baileys session "${clientId}" is not READY.`);
    }
    const jid = toWhatsappJid(recipient);
    const result = await entry.socket.sendMessage(jid, { text });
    entry.lastHeartbeatAt = new Date().toISOString();
    return { messageId: result?.key?.id ?? '' };
  }

  public async requestPairingCode(clientId: string, phoneNumber: string): Promise<string> {
    const entry = this.sessions.get(clientId);
    if (!entry) {
      throw new Error(`Baileys session "${clientId}" is not initialized.`);
    }
    entry.status = 'PAIRING';
    const digits = phoneNumber.replace(/\D/g, '');
    return entry.socket.requestPairingCode(digits);
  }

  public async checkHeartbeat(clientId: string): Promise<boolean> {
    const entry = this.sessions.get(clientId);
    if (!entry || entry.status !== 'READY') return false;
    entry.lastHeartbeatAt = new Date().toISOString();
    return true;
  }

  public getHealth(clientId: string): WhatsAppTransportHealth {
    const entry = this.sessions.get(clientId);
    if (!entry) {
      return {
        clientId,
        transport: this.transportType,
        status: 'DISCONNECTED',
        lastHeartbeatAt: null,
        restartCount: 0,
        lastDisconnectReason: BAILEYS_DISCONNECT_REASON_INIT,
      };
    }
    return {
      clientId,
      transport: this.transportType,
      status: entry.status,
      lastHeartbeatAt: entry.lastHeartbeatAt,
      restartCount: entry.restartCount,
      lastDisconnectReason: entry.lastDisconnectReason,
    };
  }
}
