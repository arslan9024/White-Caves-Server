import { startReadyWatchdog } from './engineReadyWatchdog.js';
import { classifyPairingFailure } from './pairingFailureClassifier.service.js';
import { PairingHandshakeGuard } from './pairingHandshakeGuard.js';
import { maskSessionIdForLog, normalizePhoneDigits } from '../sessionIdCodec.fp.js';
import { WhatsAppEngineStatus } from './whatsAppEngineTypes.js';
import { whatsAppFleetPersistenceService } from '../WhatsAppFleetPersistenceService.js';
import { promoteSimReadyState } from '../promoteSimReadyState.js';
import { sessionVaultService } from '../sessionVault.service.js';
import { createLogger } from '../../../utils/logger.js';

const log = createLogger('WhatsAppEngine');

export interface EngineEventWiringContext {
  clientId: string;
  getClient: () => unknown;
  isSessionActive: () => boolean;
  isClientAuthenticated: () => boolean;
  isShuttingDown: () => boolean;
  isAutoRestart: () => boolean;
  handshakeGuard: PairingHandshakeGuard;
  onQr: (qr: string) => void;
  onCode: (code: string) => void;
  onAuthenticated: () => void;
  onReady: () => void;
  onAuthFailure: (msg: string, status: WhatsAppEngineStatus, shouldHalt: boolean) => void;
  onDisconnected: (reason: string, status: WhatsAppEngineStatus, shouldHalt: boolean) => void;
  onMessage: (message: unknown) => Promise<void>;
  onAttemptReconnect: () => void;
  setWatchdogStop: (stop: (() => void) | null) => void;
  stopWatchdog: () => void;
}

/**
 * Registers hardware event listeners on a whatsapp-web.js client instance,
 * enforcing mid-handshake grace-window protection and fail-fast error classification.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function wireWhatsAppEngineEvents(client: any, ctx: EngineEventWiringContext): void {
  if (!client) return;

  client.on('qr', (qr: string) => {
    if (ctx.isSessionActive() || ctx.isClientAuthenticated() || ctx.handshakeGuard.isInGraceWindow()) {
      return;
    }
    log.info(`[WhatsAppEngine:${maskSessionIdForLog(ctx.clientId)}] STATE 1: QR Code generated — scan to authenticate`);
    ctx.onQr(qr);
  });

  client.on('code', (code: string) => {
    log.info(`[WhatsAppEngine:${maskSessionIdForLog(ctx.clientId)}] PAIRING CODE issued`);
    ctx.onCode(code);
  });

  client.on('authenticated', () => {
    log.info(`[WhatsAppEngine:${maskSessionIdForLog(ctx.clientId)}] STATE 2: Physical device authenticated — holding handshake grace lock`);
    ctx.handshakeGuard.markAuthenticated();
    ctx.onAuthenticated();

    ctx.stopWatchdog();
    const stop = startReadyWatchdog({
      clientId: ctx.clientId,
      getClient: ctx.getClient,
      isReady: ctx.isSessionActive,
      onReady: () => ctx.onReady(),
      onTimeout: () => {
        if (ctx.isAutoRestart() && !ctx.isShuttingDown()) {
          ctx.handshakeGuard.clear();
          ctx.onAttemptReconnect();
        }
      },
    });
    ctx.setWatchdogStop(stop);
  });

  client.on('ready', () => {
    if (ctx.isSessionActive()) return;
    log.info(`[WhatsAppEngine:${maskSessionIdForLog(ctx.clientId)}] STATE 3: Client ready and physical hardware link active`);
    ctx.handshakeGuard.clear();
    ctx.onReady();
    void promoteSimReadyState(ctx.clientId);
    void sessionVaultService.createAtomicSnapshot(ctx.clientId).catch(() => undefined);
  });

  client.on('auth_failure', (msg: string) => {
    log.error(`[WhatsAppEngine:${maskSessionIdForLog(ctx.clientId)}] EXCEPTION: Auth failure:`, msg);
    ctx.stopWatchdog();
    ctx.handshakeGuard.clear();
    const classified = classifyPairingFailure(msg);
    ctx.onAuthFailure(msg, classified.targetStatus, classified.shouldHaltReconnect);
    void whatsAppFleetPersistenceService.recordLifecycleEvent({
      sessionId: ctx.clientId,
      phoneDigits: normalizePhoneDigits(ctx.clientId) ?? ctx.clientId,
      eventType: classified.kind === 'RATE_LIMIT' ? 'RATE_LIMIT_429' : 'DISCONNECT',
      state: classified.kind === 'RATE_LIMIT' ? 'RATE_LIMITED' : classified.targetStatus,
      reason: msg,
      metadata: { failureKind: classified.kind, source: 'auth_failure' },
    }).catch(() => undefined);
    if (!classified.shouldHaltReconnect && ctx.isAutoRestart() && !ctx.isShuttingDown()) {
      void sessionVaultService
        .restoreFromVaultIfValid(ctx.clientId)
        .catch(() => undefined)
        .finally(() => ctx.onAttemptReconnect());
    } else if (classified.shouldHaltReconnect) {
      log.warn(`[WhatsAppEngine:${maskSessionIdForLog(ctx.clientId)}] Fail-fast (${classified.kind}) — halting reconnect loop`);
    }
  });

  client.on('disconnected', (reason: string) => {
    const classified = classifyPairingFailure(reason);
    const isTerminal = classified.kind === 'LOGOUT_401' || classified.kind === 'BANNED' || classified.kind === 'RATE_LIMIT';
    if (ctx.handshakeGuard.shouldDeferTeardown(isTerminal)) {
      log.warn(
        `[WhatsAppEngine:${maskSessionIdForLog(ctx.clientId)}] Transient disconnect during AUTHENTICATED grace window (${ctx.handshakeGuard.getRemainingGraceMs()}ms left) — deferring teardown`
      );
      return;
    }

    log.info(`[WhatsAppEngine:${maskSessionIdForLog(ctx.clientId)}] EXCEPTION: Disconnected from hardware:`, reason);
    ctx.stopWatchdog();
    ctx.handshakeGuard.clear();
    ctx.onDisconnected(reason, classified.targetStatus, classified.shouldHaltReconnect);
    void whatsAppFleetPersistenceService.recordLifecycleEvent({
      sessionId: ctx.clientId,
      phoneDigits: normalizePhoneDigits(ctx.clientId) ?? ctx.clientId,
      eventType: classified.kind === 'RATE_LIMIT' ? 'RATE_LIMIT_429' : 'DISCONNECT',
      state: classified.kind === 'RATE_LIMIT' ? 'RATE_LIMITED' : classified.targetStatus,
      reason,
      metadata: { failureKind: classified.kind, source: 'disconnected' },
    }).catch(() => undefined);
    if (!classified.shouldHaltReconnect && ctx.isAutoRestart() && !ctx.isShuttingDown()) {
      void sessionVaultService
        .restoreFromVaultIfValid(ctx.clientId)
        .catch(() => undefined)
        .finally(() => ctx.onAttemptReconnect());
    } else if (classified.shouldHaltReconnect) {
      log.warn(`[WhatsAppEngine:${maskSessionIdForLog(ctx.clientId)}] Fail-fast (${classified.kind}) — halting reconnect loop`);
    }
  });

  client.on('message', async (message: unknown) => {
    await ctx.onMessage(message);
  });

  log.info(`[WhatsAppEngine:${maskSessionIdForLog(ctx.clientId)}] Hardware event listeners registered`);
}
