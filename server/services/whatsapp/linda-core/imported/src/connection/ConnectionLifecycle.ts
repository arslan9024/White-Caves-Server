export interface ConnectionLifecycleTarget {
  phoneNumber: string;
  state: string;
  isDestroyed: boolean;
  authRequired: boolean;
  authenticationFailed: boolean;
  isInitializing: boolean;
  isRestore?: boolean;
  acceptEvents: boolean;
  initializationPending: boolean;
  errorCount: number;
  circuitBreakerThreshold: number;
  connectionFailureReason: string | null;
  cancelInitialization: (() => void) | null;
  client: {
    once: (event: string, fn: (...args: unknown[]) => void) => void;
    on: (event: string, fn: (...args: unknown[]) => void) => void;
    removeListener: (event: string, fn: (...args: unknown[]) => void) => void;
    initialize: () => Promise<void>;
  };
  setState: (state: string) => void;
  log: (msg: string, level?: string) => void;
  handleInitializeError: (msg: string) => void;
}

export async function initializeClientImpl(mgr: ConnectionLifecycleTarget): Promise<boolean> {
  if (mgr.isDestroyed) return false;
  if (mgr.authRequired) {
    mgr.log(`[${mgr.phoneNumber}] Authentication is required. Choose an explicit link command.`, 'warn');
    return false;
  }
  if (mgr.isInitializing || mgr.state === 'CONNECTING') {
    mgr.log(`[${mgr.phoneNumber}] Initialize already in progress`, 'warn');
    return false;
  }

  if (mgr.errorCount >= mgr.circuitBreakerThreshold) {
    mgr.log(`[${mgr.phoneNumber}] ⚠️  Circuit breaker active (${mgr.errorCount}/${mgr.circuitBreakerThreshold})`, 'error');
    mgr.setState('SUSPENDED');
    return false;
  }

  if (mgr.state === 'CONNECTED') return true;

  mgr.isInitializing = true;
  mgr.setState('CONNECTING');

  const client = mgr.client;
  mgr.acceptEvents = true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let settle: { resolve: (v: boolean) => void; reject: (e: Error) => void } = {
    resolve: () => {},
    reject: () => {},
  };
  const outcome = new Promise<boolean>((resolve, reject) => {
    settle = { resolve, reject };
  });
  const onReady = () => settle.resolve(true);
  const onAuthFailure = (msg: unknown) => {
    mgr.authRequired = true;
    mgr.authenticationFailed = true;
    settle.reject(new Error(`Authentication failed: ${String(msg)}`));
  };
  const onQR = () => {
    if (!mgr.isRestore) return;
    mgr.authRequired = true;
    settle.reject(new Error('WhatsApp requested fresh authentication; saved profile retained'));
  };
  const onDisconnected = (reason: unknown) =>
    settle.reject(new Error(`Disconnected during initialization: ${String(reason)}`));
  const onError = (error: unknown) =>
    settle.reject(error instanceof Error ? error : new Error(String(error)));
  mgr.cancelInitialization = () => settle.reject(new Error('Session initialization cancelled'));
  client.once('ready', onReady);
  client.once('auth_failure', onAuthFailure);
  client.on('qr', onQR);
  client.once('disconnected', onDisconnected);
  client.once('error', onError);
  try {
    mgr.log(`[${mgr.phoneNumber}] Initializing WhatsApp client...`, 'info');
    timer = setTimeout(() => settle.reject(new Error('Client readiness timeout after 5 minutes')), 300000);
    mgr.initializationPending = true;
    const launch = Promise.resolve()
      .then(() => client.initialize())
      .finally(() => {
        mgr.initializationPending = false;
      });
    return await Promise.race([outcome, launch.then(() => outcome)]);
  } catch (error: unknown) {
    mgr.acceptEvents = false;
    mgr.connectionFailureReason = error instanceof Error ? error.message : String(error);
    if (!mgr.isDestroyed) mgr.handleInitializeError(mgr.connectionFailureReason);
    return false;
  } finally {
    if (timer) clearTimeout(timer);
    mgr.isInitializing = false;
    if (mgr.authRequired) {
      mgr.initializationPending = false;
    }
    mgr.cancelInitialization = null;
    client.removeListener('ready', onReady);
    client.removeListener('auth_failure', onAuthFailure);
    client.removeListener('qr', onQR);
    client.removeListener('disconnected', onDisconnected);
    client.removeListener('error', onError);
  }
}
