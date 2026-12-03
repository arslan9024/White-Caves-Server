import { format } from 'node:util';
import { emitTelemetryLog, type TelemetrySeverity } from '../websocket/telemetry/telemetryNamespace.js';

type ConsoleMethod = 'log' | 'warn' | 'error';

const METHOD_SEVERITY: Record<ConsoleMethod, TelemetrySeverity> = {
  log: 'INFO',
  warn: 'WARN',
  error: 'ERROR',
};

const DEFAULT_WINDOW_MS = 5000;
let installed = false;

/**
 * Collapses consecutive identical console.log / warn / error lines within a
 * short time window so high-frequency server logs do not flood PowerShell.
 */
export function installConsoleLogDeduplicator(windowMs = DEFAULT_WINDOW_MS): void {
  if (installed) return;
  installed = true;

  const originals: Record<ConsoleMethod, (...args: unknown[]) => void> = {
    log: console.log.bind(console),
    warn: console.warn.bind(console),
    error: console.error.bind(console),
  };

  let lastKey = '';
  let lastMethod: ConsoleMethod = 'log';
  let lastTimestamp = 0;
  let repeatCount = 0;

  const flushRepeats = (): void => {
    if (repeatCount <= 0) return;
    const summary = `[dedup] Previous ${lastMethod} repeated ${repeatCount}x`;
    originals[lastMethod](summary);
    emitTelemetryLog(METHOD_SEVERITY[lastMethod], 'All Logs', summary);
    repeatCount = 0;
  };

  const normalizeDedupKey = (method: ConsoleMethod, text: string): string =>
    `${method}:${text
      .replace(/\[\d{4}-\d{2}-\d{2}T[\d:.]+Z\]/g, '[TS]')
      .replace(/phone=\*{3}\d+/g, 'phone=***XXXX')}`;

  const wrap =
    (method: ConsoleMethod) =>
    (...args: unknown[]): void => {
      const now = Date.now();
      const formatted = format(...args);
      const key = normalizeDedupKey(method, formatted);

      if (key === lastKey && now - lastTimestamp <= windowMs) {
        repeatCount += 1;
        lastTimestamp = now;
        return;
      }

      flushRepeats();
      lastKey = key;
      lastMethod = method;
      lastTimestamp = now;
      originals[method](...args);
      emitTelemetryLog(METHOD_SEVERITY[method], 'All Logs', formatted);
    };

  console.log = wrap('log');
  console.warn = wrap('warn');
  console.error = wrap('error');
  process.once('beforeExit', flushRepeats);
}
