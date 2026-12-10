import { categorizeError } from './ConnectionEnhancements.js';

export interface ConnectionRecoveryTarget {
  phoneNumber: string;
  botId: string | null;
  state: string;
  authRequired: boolean;
  authenticationFailed: boolean;
  isDestroyed: boolean;
  isReconnecting: boolean;
  reconnectRequested: boolean;
  reconnectAttempts: number;
  maxReconnectAttempts: number;
  baseRetryDelay: number;
  maxRetryDelay: number;
  reconnectTimer: ReturnType<typeof setTimeout> | null;
  errorCount: number;
  circuitBreakerTrips: number;
  errorResetTimer: ReturnType<typeof setTimeout> | null;
  connectionFailureReason: string | null;
  _ctx: {
    deviceLinkedManager?: { updateDeviceMetadata: (phone: string, data: Record<string, unknown>) => void };
    sessionRecovery?: { recover: (phone: string, opts: Record<string, unknown>) => Promise<void> };
  };
  metrics: {
    totalErrors: number;
    lastErrorMessage: string | null;
    lastErrorTime: number | null;
    lastErrorCategory: string | null;
    lastErrorStrategy: string | null;
    totalReconnects: number;
  };
  setState: (state: string) => void;
  log: (msg: string, level?: string) => void;
  scheduleReconnect: () => void;
  activateCircuitBreaker: () => void;
}

export function handleInitializeErrorImpl(mgr: ConnectionRecoveryTarget, errorMsg: string) {
  if (mgr.authRequired) {
    mgr.connectionFailureReason = errorMsg;
    mgr.setState('AUTH_REQUIRED');
    mgr.log(`[${mgr.phoneNumber}] Recovery stopped: authentication is required. Saved profile is preserved.`, 'warn');
    return;
  }
  const errorInfo = categorizeError(errorMsg);
  if (errorInfo.category === 'AUTH') mgr.authRequired = true;

  mgr.metrics.totalErrors++;
  mgr.metrics.lastErrorMessage = errorMsg;
  mgr.metrics.lastErrorTime = Date.now();
  mgr.metrics.lastErrorCategory = errorInfo.category;
  mgr.metrics.lastErrorStrategy = errorInfo.strategy;

  if (errorInfo.severity === 'CRITICAL') {
    mgr.errorCount++;
  }

  const logLevel = errorInfo.category === 'AUTH' ? 'error' : 'warn';
  mgr.log(
    `[${mgr.phoneNumber}] ${errorInfo.category === 'AUTH' ? '❌' : '⚠️'} Error (${errorInfo.category}): ${errorMsg}`,
    logLevel
  );
  mgr.log(
    `[${mgr.phoneNumber}]    Strategy: ${errorInfo.strategy} | Recoverable: ${errorInfo.recoverable}`,
    'debug'
  );

  if (!errorInfo.recoverable) {
    mgr.connectionFailureReason = errorMsg;
    mgr.log(
      `[${mgr.phoneNumber}]    ⚠️  Manual intervention required: ${errorInfo.description}`,
      'warn'
    );
  }

  mgr.setState(mgr.authRequired ? 'AUTH_REQUIRED' : 'ERROR');
  mgr.connectionFailureReason = errorMsg;
  mgr._ctx.deviceLinkedManager?.updateDeviceMetadata(mgr.phoneNumber, {
    status: mgr.authRequired ? 'auth_required' : 'restore_failed',
    isOnline: false,
    lastError: errorMsg,
  });
  if (errorInfo.recoverable && !mgr.authRequired) mgr.scheduleReconnect();
}

export function scheduleReconnectImpl(mgr: ConnectionRecoveryTarget) {
  if (mgr.isDestroyed || mgr.reconnectTimer || ['SUSPENDED', 'CONNECTED'].includes(mgr.state) || mgr.authRequired) return;
  if (mgr.isReconnecting) {
    mgr.reconnectRequested = true;
    return;
  }

  mgr.reconnectAttempts++;

  const delay = Math.min(
    mgr.baseRetryDelay * Math.pow(2, mgr.reconnectAttempts - 1),
    mgr.maxRetryDelay
  ) + Math.random() * 1000;

  mgr.log(`[${mgr.phoneNumber}] Reconnect in ${Math.round(delay / 1000)}s (Attempt ${mgr.reconnectAttempts}/${mgr.maxReconnectAttempts})`, 'info');

  if (mgr.reconnectAttempts > mgr.maxReconnectAttempts) {
    mgr.log(`[${mgr.phoneNumber}] Retry budget exhausted; cooling down before retrying the saved session.`, 'warn');
    mgr.activateCircuitBreaker();
    return;
  }

  mgr.reconnectTimer = setTimeout(async () => {
    mgr.reconnectTimer = null;
    if (!mgr.isDestroyed && !['SUSPENDED', 'CONNECTED'].includes(mgr.state) && !mgr.authRequired) {
      mgr.isReconnecting = true;
      mgr.metrics.totalReconnects++;
      try {
        mgr.log(`[${mgr.phoneNumber}] Reconnecting with saved profile ${mgr.botId}; authentication data is preserved.`, 'info');
        if (!mgr._ctx.sessionRecovery) throw new Error('Session recovery service is unavailable');
        await mgr._ctx.sessionRecovery.recover(mgr.phoneNumber, {
          source: 'automatic',
          connectionManager: mgr,
        });
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        if (mgr.isDestroyed) {
          mgr.log(`[${mgr.phoneNumber}] Reconnect ended during shutdown: ${message}`, 'warn');
          return;
        }
        mgr.connectionFailureReason = message;
        mgr.setState(mgr.authRequired ? 'AUTH_REQUIRED' : 'ERROR');
        mgr._ctx.deviceLinkedManager?.updateDeviceMetadata(mgr.phoneNumber, {
          status: mgr.authenticationFailed ? 'auth_failed' : mgr.authRequired ? 'auth_required' : 'restore_failed',
          isOnline: false,
          lastError: message,
        });
        mgr.log(`[${mgr.phoneNumber}] Reconnect failed: ${message}`, 'error');
        mgr.scheduleReconnect();
      } finally {
        mgr.isReconnecting = false;
        if (mgr.reconnectRequested) {
          mgr.reconnectRequested = false;
          mgr.scheduleReconnect();
        }
      }
    }
  }, delay);
}

export function activateCircuitBreakerImpl(mgr: ConnectionRecoveryTarget) {
  mgr.circuitBreakerTrips++;
  const progressiveDurations = [60000, 300000, 900000, 1800000];
  const cooldown = progressiveDurations[Math.min(mgr.circuitBreakerTrips - 1, progressiveDurations.length - 1)];

  mgr.setState('SUSPENDED');
  mgr.log(`[${mgr.phoneNumber}] 🔴 Circuit breaker #${mgr.circuitBreakerTrips} activated for ${cooldown / 1000}s`, 'error');

  if (mgr.errorResetTimer) clearTimeout(mgr.errorResetTimer);

  mgr.errorResetTimer = setTimeout(() => {
    mgr.errorResetTimer = null;
    if (mgr.isDestroyed || mgr.authRequired || mgr.state !== 'SUSPENDED') return;
    mgr.log(`[${mgr.phoneNumber}] Circuit breaker reset (trip #${mgr.circuitBreakerTrips})`, 'info');
    mgr.errorCount = 0;
    mgr.reconnectAttempts = 0;
    mgr.setState('DISCONNECTED');
    mgr.scheduleReconnect();
  }, cooldown);
}
