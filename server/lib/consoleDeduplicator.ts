import { format } from 'node:util';

type ConsoleMethod = 'log' | 'warn' | 'error';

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
    originals[lastMethod](`[dedup] Previous ${lastMethod} repeated ${repeatCount}x`);
    repeatCount = 0;
  };

  const wrap =
    (method: ConsoleMethod) =>
    (...args: unknown[]): void => {
      const now = Date.now();
      const key = `${method}:${format(...args)}`;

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
    };

  console.log = wrap('log');
  console.warn = wrap('warn');
  console.error = wrap('error');
  process.once('beforeExit', flushRepeats);
}
