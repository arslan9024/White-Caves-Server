export interface ConnectionDiagnosticsTarget {
  phoneNumber: string;
  botId: string | null;
  state: string;
  isInitializing: boolean;
  reconnectAttempts: number;
  maxReconnectAttempts: number;
  errorCount: number;
  circuitBreakerTrips: number;
  sessionCreatedAt: number | null;
  connectionFailureReason: string | null;
  _browserPid: number | null;
  client?: { pupBrowser?: { process?: () => { pid?: number; exitCode?: number | null; killed?: boolean; kill?: () => boolean } | null } };
  log: (msg: string, level?: string) => void;
  metrics: {
    averageSessionDuration: number;
    lastErrorMessage: string | null;
    lastErrorTime: number | null;
    totalConnections: number;
    totalDisconnections: number;
    totalReconnects: number;
    totalErrors: number;
    totalRecoveries: number;
    qrCodesGenerated: number;
    browserProcessKills: number;
    lockRecoveries: number;
    stateHistory: Array<{ at: number; from?: string; to?: string }>;
  };
}

export function formatDuration(ms: number): string {
  if (!ms || ms <= 0) return '0s';
  const s = Math.floor(ms / 1000);
  const m = Math.floor(s / 60);
  const h = Math.floor(m / 60);
  const d = Math.floor(h / 24);
  if (d > 0) return `${d}d ${h % 24}h ${m % 60}m`;
  if (h > 0) return `${h}h ${m % 60}m ${s % 60}s`;
  if (m > 0) return `${m}m ${s % 60}s`;
  return `${s}s`;
}

export function trackBrowserPidImpl(
  mgr: ConnectionDiagnosticsTarget,
  client: { pupBrowser?: { process?: () => { pid?: number } | null } } | null | undefined,
) {
  try {
    if (client?.pupBrowser?.process) {
      const proc = client.pupBrowser.process();
      if (proc?.pid) {
        mgr._browserPid = proc.pid;
        mgr.log(`[${mgr.phoneNumber}] Browser PID tracked: ${proc.pid}`, 'info');
      }
    }
  } catch { /* best effort */ }
}

export function killBrowserProcessesImpl(mgr: ConnectionDiagnosticsTarget) {
  const browserProcess = mgr.client?.pupBrowser?.process?.();
  if (!browserProcess || browserProcess.exitCode !== null || browserProcess.killed) return;
  if (browserProcess.kill?.()) mgr.metrics.browserProcessKills++;
}

export function getStatusImpl(mgr: ConnectionDiagnosticsTarget) {
  return {
    phoneNumber: mgr.phoneNumber,
    state: mgr.state,
    isConnected: mgr.state === 'CONNECTED',
    reconnectAttempts: mgr.reconnectAttempts,
    errorCount: mgr.errorCount,
    uptime: mgr.sessionCreatedAt ? Date.now() - mgr.sessionCreatedAt : 0,
  };
}

export function getDetailedStatusImpl(mgr: ConnectionDiagnosticsTarget) {
  const uptime = mgr.sessionCreatedAt ? Date.now() - mgr.sessionCreatedAt : 0;
  const uptimeStr = formatDuration(uptime);
  const avgSession = formatDuration(mgr.metrics.averageSessionDuration);

  return {
    phoneNumber: mgr.phoneNumber,
    botId: mgr.botId,
    state: mgr.state,
    isConnected: mgr.state === 'CONNECTED',
    isInitializing: mgr.isInitializing,
    uptime: uptimeStr,
    uptimeMs: uptime,
    reconnectAttempts: mgr.reconnectAttempts,
    maxReconnectAttempts: mgr.maxReconnectAttempts,
    errorCount: mgr.errorCount,
    circuitBreakerTrips: mgr.circuitBreakerTrips,
    lastError: mgr.metrics.lastErrorMessage,
    lastErrorTime: mgr.metrics.lastErrorTime ? new Date(mgr.metrics.lastErrorTime).toISOString() : null,
    connectionFailureReason: mgr.connectionFailureReason,
    totalConnections: mgr.metrics.totalConnections,
    totalDisconnections: mgr.metrics.totalDisconnections,
    totalReconnects: mgr.metrics.totalReconnects,
    totalErrors: mgr.metrics.totalErrors,
    totalRecoveries: mgr.metrics.totalRecoveries,
    averageSessionDuration: avgSession,
    qrCodesGenerated: mgr.metrics.qrCodesGenerated,
    browserProcessKills: mgr.metrics.browserProcessKills,
    lockRecoveries: mgr.metrics.lockRecoveries,
    recentTransitions: mgr.metrics.stateHistory.slice(-5).map((t) => ({
      ...t,
      at: new Date(t.at).toLocaleTimeString(),
    })),
    browserPid: mgr._browserPid,
  };
}
