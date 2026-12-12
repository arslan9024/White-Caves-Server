import { handleIncomingMessageCore, sendMessageCore, broadcastMessageCore, requestPairingCodeCore } from './whatsAppIncomingHandler.js';
import { getConversationsHelper, getConversationHistoryHelper, disconnectHelper, setStatusHelper } from './whatsAppEngineLifecycle.js';
import { EventEmitter } from 'events';
import { getSocketServer } from '../../socketServer.js';
import { startReadyWatchdog } from './engineReadyWatchdog.js';
import { fleetCircuitBreaker } from './simCircuitBreaker.js';
import { fleetErrorRing } from './fleetErrorRingBuffer.js';
import {
  LINDA_SESSIONS_PATH,
  LINDA_HEADLESS,
  LINDA_RECONNECT_DELAY,
  LINDA_MAX_RECONNECT_ATTEMPTS,
} from '../../../config/env.js';
import {
  type WhatsAppMessage,
  type WhatsAppEngineConfig,
  type WhatsAppEngineStats,
  type WhatsAppChatSummary,
  type WhatsAppBroadcastResult,
  WhatsAppEngineStatus,
} from './whatsAppEngineTypes.js';
import {
  normalizeIncomingMessage,
  formatChatId,
  sanitizePhoneNumber,
} from './whatsAppMessageHelpers.js';
import { setWhatsAppEngine } from './whatsAppEngineRegistry.js';
import {
  initializeWhatsAppClient,
  calculateReconnectDelay,
} from './whatsAppLifecycleManager.js';
import {
  callWorkerRpc,
  isIsolatedWorkerMode,
  registerWorkerEngineProxy,
  type WorkerEngineSnapshot,
} from '../worker/lindaWorkerBridge.js';

export interface WhatsAppEngineCore extends EventEmitter {
  isHardwareConnected(): boolean;
  initialize(): Promise<void>;
  requestPairingCode(phoneNumber: string): Promise<string>;
  sendMessage(phoneNumber: string, message: string): Promise<string>;
  broadcastMessage(phoneNumbers: string[], message: string): Promise<WhatsAppBroadcastResult[]>;
  getMessageQueue(): WhatsAppMessage[];
  getConversations(): Promise<WhatsAppChatSummary[]>;
  getConversationHistory(phoneNumber: string, limit?: number): Promise<WhatsAppMessage[]>;
  getQRCode(): string | null;
  disconnect(): Promise<void>;
  getStatus(): WhatsAppEngineStatus;
  isConnected(): boolean;
  getStats(): WhatsAppEngineStats;
}

/**
 * Generic WhatsApp Engine Client with WebSocket push telemetry
 */
export class WhatsAppEngine extends EventEmitter implements WhatsAppEngineCore {
  private status: WhatsAppEngineStatus = WhatsAppEngineStatus.DISCONNECTED;
  private config: Omit<Required<WhatsAppEngineConfig>, 'pairWithPhoneNumber'> &
    Pick<WhatsAppEngineConfig, 'pairWithPhoneNumber'>;
  private reconnectAttempts = 0;
  private sessionActive = false;
  private clientAuthenticated = false;
  private messageQueue: WhatsAppMessage[] = [];
  private qrCode: string | null = null;
  private messagesSent = 0;
  private messagesReceived = 0;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private client: any = null;
  private initPromise: Promise<void> | null = null;
  private watchdogStop: (() => void) | null = null;
  private isShuttingDown = false;

  constructor(config: WhatsAppEngineConfig) {
    super();
    this.config = {
      clientId: config.clientId,
      authStrategy: 'LOCAL_AUTH',
      sessionPath: config.sessionPath ?? LINDA_SESSIONS_PATH,
      headless: config.headless ?? LINDA_HEADLESS,
      autoRestart: config.autoRestart ?? true,
      maxReconnectAttempts: config.maxReconnectAttempts ?? LINDA_MAX_RECONNECT_ATTEMPTS,
      reconnectDelay: config.reconnectDelay ?? LINDA_RECONNECT_DELAY,
      pairWithPhoneNumber: config.pairWithPhoneNumber,
    };
    setWhatsAppEngine(this.config.clientId, this);
    if (isIsolatedWorkerMode()) {
      registerWorkerEngineProxy(this.config.clientId, {
        onSnapshot: (snap: any) => this.applyWorkerSnapshot(snap),
        onEvent: (event: any, payload: any) => this.handleWorkerEvent(event, payload),
      });
    }
  }

  public getClientId(): string {
    return this.config.clientId;
  }

  private stopWatchdog(): void {
    this.watchdogStop?.();
    this.watchdogStop = null;
  }

  private applyWorkerSnapshot(snap: WorkerEngineSnapshot): void {
    this.qrCode = snap.qrCode;
    this.sessionActive = snap.sessionActive;
    this.clientAuthenticated = snap.clientAuthenticated;
    this.messagesSent = snap.messagesSent;
    this.messagesReceived = snap.messagesReceived;
    this.reconnectAttempts = snap.reconnectAttempts;
    this.setStatus(snap.status);
  }

  private handleWorkerEvent(event: string, payload: unknown): void {
    if (event === 'status_changed') return;
    if (event === 'message' && payload && typeof payload === 'object') {
      const wrapped = payload as WhatsAppMessage;
      if (this.messageQueue.length >= 500) this.messageQueue.shift();
      this.messageQueue.push(wrapped);
      this.emit('message', wrapped);
      getSocketServer()?.emitLindaMessage(wrapped);
      return;
    }
    this.emit(event, payload);
  }

  private markReady(): void {
    this.stopWatchdog();
    this.qrCode = null;
    this.reconnectAttempts = 0;
    this.clientAuthenticated = true;
    this.sessionActive = true;
    this.setStatus(WhatsAppEngineStatus.READY);
    this.emit('ready');
  }

  public isHardwareConnected(): boolean {
    return (
      this.clientAuthenticated && this.sessionActive && this.status === WhatsAppEngineStatus.READY
    );
  }

  public async initialize(): Promise<void> {
    if (this.sessionActive && this.clientAuthenticated) return;
    if (this.initPromise) return this.initPromise;

    this.isShuttingDown = false;
    if (isIsolatedWorkerMode()) {
      this.initPromise = (async () => {
        const snap = await callWorkerRpc<WorkerEngineSnapshot>('initialize', this.config.clientId, {
          config: this.config,
        });
        if (snap) this.applyWorkerSnapshot(snap);
      })().finally(() => {
        this.initPromise = null;
      });
      return this.initPromise;
    }

    this.initPromise = (async () => {
      try {
        this.stopWatchdog();
        if (this.client) {
          const prevClient = this.client;
          this.client = null;
          await Promise.race([
            prevClient.destroy().catch(() => {}),
            new Promise<void>((resolve) => setTimeout(resolve, 8_000)),
          ]);
        }
        this.clientAuthenticated = false;
        this.client = await initializeWhatsAppClient(
          this,
          this.config,
          (s: any) => this.setStatus(s),
          (client: any) => this.setupEventListeners(client),
          (client: any) => {
            this.client = client;
          }
        );
      } catch (error: any) {
        this.clientAuthenticated = false;
        this.setStatus(WhatsAppEngineStatus.ERROR);
        console.error(`[WhatsAppEngine] Initialization failed for ${this.config.clientId}:`, error);
        this.emit('error', error);
        if (this.config.autoRestart && !this.isShuttingDown && this.reconnectAttempts < this.config.maxReconnectAttempts) {
          void this.attemptReconnect();
        }
        throw error;
      } finally {
        this.initPromise = null;
      }
    })();

    return this.initPromise;
  }

  private setupEventListeners(client: any): void {
    if (!client) return;

    client.on('qr', (qr: string) => {
      if (this.sessionActive || this.clientAuthenticated) {
        return;
      }
      console.log(`[WhatsAppEngine:${this.config.clientId}] STATE 1: QR Code generated — scan to authenticate`);
      this.clientAuthenticated = false;
      this.qrCode = qr;
      this.emit('qr', qr);
    });

    client.on('code', (code: string) => {
      console.log(`[WhatsAppEngine:${this.config.clientId}] PAIRING CODE: ${code}`);
      this.emit('code', code);
    });

    client.on('authenticated', () => {
      console.log(`[WhatsAppEngine:${this.config.clientId}] STATE 2: Physical device authenticated successfully`);
      this.clientAuthenticated = true;
      this.emit('authenticated');

      this.stopWatchdog();
      this.watchdogStop = startReadyWatchdog({
        clientId: this.config.clientId,
        getClient: () => this.client,
        isReady: () => this.sessionActive,
        onReady: () => this.markReady(),
        onTimeout: () => {
          if (this.config.autoRestart && !this.isShuttingDown) void this.attemptReconnect();
        },
      });
    });

    client.on('ready', () => {
      if (this.sessionActive) return;
      console.log(`[WhatsAppEngine:${this.config.clientId}] STATE 3: Client ready and physical hardware link active`);
      this.markReady();
    });

    client.on('auth_failure', (msg: string) => {
      console.error(`[WhatsAppEngine:${this.config.clientId}] EXCEPTION: Auth failure:`, msg);
      this.stopWatchdog();
      this.clientAuthenticated = false;
      this.sessionActive = false;
      this.qrCode = null;
      const isLogoutOr401 = /401|logged[_\s-]?out|unpaired|logout/i.test(String(msg || ''));
      this.setStatus(isLogoutOr401 ? WhatsAppEngineStatus.PAIRING_REQUIRED : WhatsAppEngineStatus.ERROR);
      this.emit('auth_failure', msg);
      if (!isLogoutOr401 && this.config.autoRestart && !this.isShuttingDown) {
        this.attemptReconnect();
      } else if (isLogoutOr401) {
        console.warn(`[WhatsAppEngine:${this.config.clientId}] Fail-fast 401/logout detected — halting reconnect loop (PAIRING_REQUIRED)`);
      }
    });

    client.on('disconnected', (reason: string) => {
      console.log(`[WhatsAppEngine:${this.config.clientId}] EXCEPTION: Disconnected from hardware:`, reason);
      this.stopWatchdog();
      this.clientAuthenticated = false;
      this.sessionActive = false;
      this.qrCode = null;
      const isLogoutOr401 = /401|logged[_\s-]?out|unpaired|logout/i.test(String(reason || ''));
      this.setStatus(isLogoutOr401 ? WhatsAppEngineStatus.PAIRING_REQUIRED : WhatsAppEngineStatus.DISCONNECTED);
      this.emit('disconnected', reason);
      if (!isLogoutOr401 && this.config.autoRestart && !this.isShuttingDown) {
        this.attemptReconnect();
      } else if (isLogoutOr401) {
        console.warn(`[WhatsAppEngine:${this.config.clientId}] Fail-fast 401/logout detected — halting reconnect loop (PAIRING_REQUIRED)`);
      }
    });

    client.on('message', async (message: unknown) => {
      await this.handleIncomingMessage(message);
    });

    console.log(`[WhatsAppEngine:${this.config.clientId}] Hardware event listeners registered`);
  }

  public async requestPairingCode(phoneNumber: string): Promise<string> { return requestPairingCodeCore(this, phoneNumber); }
  public async sendMessage(phoneNumber: string, message: string): Promise<string> { return sendMessageCore(this, phoneNumber, message); }
  public async broadcastMessage(phoneNumbers: string[], message: string) { return broadcastMessageCore(this, phoneNumbers, message); }
  private async handleIncomingMessage(message: unknown): Promise<void> {
    return handleIncomingMessageCore(this, message);
  }
  public getMessageQueue(): WhatsAppMessage[] {
    const msgs = [...this.messageQueue];
    this.messageQueue = [];
    return msgs;
  }

  public async getConversations(): Promise<WhatsAppChatSummary[]> { return getConversationsHelper(this); }
  public async getConversationHistory(phoneNumber: string, limit = 50): Promise<WhatsAppMessage[]> { return getConversationHistoryHelper(this, phoneNumber, limit); }
  public getQRCode(): string | null { return this.qrCode; }
  public async disconnect(): Promise<void> { return disconnectHelper(this); }
  public getStatus(): WhatsAppEngineStatus {
    return this.status;
  }

  public isConnected(): boolean {
    return this.status === WhatsAppEngineStatus.READY && this.sessionActive;
  }

  public getStats(): WhatsAppEngineStats {
    return { status: this.status, isConnected: this.isConnected(), queuedMessages: this.messageQueue.length, reconnectAttempts: this.reconnectAttempts, messagesSent: this.messagesSent, messagesReceived: this.messagesReceived };
  }

  private setStatus(newStatus: WhatsAppEngineStatus): void { setStatusHelper(this, newStatus); }

  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;

  private async attemptReconnect(): Promise<void> {
    if (this.isShuttingDown || isIsolatedWorkerMode()) return;
    if (this.status === WhatsAppEngineStatus.RECONNECTING || this.reconnectTimer) return;
    if (this.reconnectAttempts >= this.config.maxReconnectAttempts || !fleetCircuitBreaker.canAttempt(this.config.clientId)) {
      this.setStatus(WhatsAppEngineStatus.ERROR);
      return;
    }
    this.stopWatchdog();
    this.reconnectAttempts += 1;
    const delay = calculateReconnectDelay(this.config.reconnectDelay, this.reconnectAttempts);
    this.setStatus(WhatsAppEngineStatus.RECONNECTING);
    this.reconnectTimer = setTimeout(async () => {
      this.reconnectTimer = null;
      if (this.isShuttingDown) return;
      try {
        this.sessionActive = false;
        if (this.client) {
          const prevClient = this.client;
          this.client = null;
          await Promise.race([prevClient.destroy().catch(() => {}), new Promise<void>((resolve) => setTimeout(resolve, 8_000))]);
        }
        await this.initialize();
      } catch (err: any) {
        const errMsg = err instanceof Error ? err.message : String(err);
        fleetCircuitBreaker.recordFailure(this.config.clientId);
        fleetErrorRing.record(this.config.clientId, errMsg);
        console.error(`[WhatsAppEngine:${this.config.clientId}] Reconnection failed:`, errMsg);
        const lower = errMsg.toLowerCase();
        const isTerminalOrRateLimit =
          lower.includes('too many attempts') ||
          lower.includes('rate limit') ||
          lower.includes('rate_limit') ||
          lower.includes('banned') ||
          lower.includes('restricted') ||
          lower.includes('auth_failure') ||
          lower.includes('logout');
        if (isTerminalOrRateLimit) {
          console.warn(
            `[WhatsAppEngine:${this.config.clientId}] Rate-limit/ban/auth failure detected — halting reconnect loop (fail-fast).`
          );
          this.setStatus(WhatsAppEngineStatus.ERROR);
          return;
        }
        await this.attemptReconnect();
      }
    }, delay);
  }
}

