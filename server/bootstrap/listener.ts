import { execFileSync } from 'node:child_process';
import { createServer } from 'http';
import logger from '../utils/logger.js';
import { resolveServicePort } from '../../shared/contracts/networkConfig.fp.js';
import { setRuntimeSocketReady } from './readinessState.js';
import { PORT_PROBE_TIMEOUT_MS } from './listener.constants.js';

export const PREFERRED_PORT = resolveServicePort(
  'server',
  process.env.PORT || process.env.API_PORT
);

export const parsePort = (value: string | number): number => {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) {
    logger.error('Invalid API port configuration');
    throw new RangeError('API_PORT/PORT must be an integer between 1 and 65535');
  }
  return parsed;
};

const rawHost = (process.env.HOST || '').trim();
export const DEFAULT_BIND_HOST = !rawHost || rawHost === 'localhost' ? '0.0.0.0' : rawHost;

export const detectBlockingPidOnPort = (port: number): string | null => {
  try {
    if (process.platform === 'win32') {
      const out = execFileSync('netstat', ['-ano', '-p', 'TCP'], {
        encoding: 'utf8',
        timeout: PORT_PROBE_TIMEOUT_MS,
        stdio: ['ignore', 'pipe', 'ignore'],
      });
      const token = `:${port}`;
      for (const line of out.split(/\r?\n/)) {
        if (!line.includes('LISTENING') || !line.includes(token)) continue;
        const parts = line.trim().split(/\s+/);
        const localAddr = parts[1] ?? '';
        const pid = parts[parts.length - 1] ?? '';
        if (localAddr.endsWith(token) && /^\d+$/.test(pid) && pid !== '0') {
          return pid;
        }
      }
      return null;
    }
    const out = execFileSync('lsof', ['-ti', `tcp:${port}`, '-sTCP:LISTEN'], {
      encoding: 'utf8',
      timeout: 1500,
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    const firstPid = out.split(/\r?\n/)[0]?.trim();
    return firstPid && /^\d+$/.test(firstPid) ? firstPid : null;
  } catch {
    return null;
  }
};

export const listenWithPortFallback = async (
  server: ReturnType<typeof createServer>,
  preferredPort: number,
  options: { enableFallback: boolean; maxAttempts?: number; host?: string }
): Promise<number> => {
  const maxAttempts = Math.max(1, options.maxAttempts ?? 12);
  const bindHost = options.host || DEFAULT_BIND_HOST;
  let attempts = 0;
  let suppressedRetryLogs = 0;

  return new Promise<number>((resolve, reject) => {
    const tryListen = (port: number): void => {
      const onListening = (): void => {
        server.off('error', onError);
        server.off('listening', onListening);

        if (suppressedRetryLogs > 0) {
          logger.warn(
            `Suppressed ${suppressedRetryLogs} additional port retry log(s) during fallback before binding to ${port}`
          );
        }

        setRuntimeSocketReady(true, port);
        resolve(port);
      };

      const onError = (error: NodeJS.ErrnoException): void => {
        server.off('error', onError);
        server.off('listening', onListening);

        if (
          error.code === 'EADDRINUSE' &&
          options.enableFallback &&
          attempts < maxAttempts &&
          port < 65535
        ) {
          attempts += 1;
          const nextPort = port + 1;
          const shouldLogRetry = attempts <= 3 || attempts % 5 === 0 || attempts === maxAttempts;
          if (shouldLogRetry) {
            logger.warn(`Port ${port} is already in use — retrying on ${nextPort}`);
          } else {
            suppressedRetryLogs += 1;
          }
          tryListen(nextPort);
          return;
        }

        if (error.code === 'EADDRINUSE') {
          const blockingPid = detectBlockingPidOnPort(port);
          const pidHint = blockingPid
            ? `Blocking PID: ${blockingPid} (stop it with: Stop-Process -Id ${blockingPid} -Force)`
            : 'Run `netstat -ano | findstr :' + port + '` to inspect the blocking process';
          logger.error(
            `Canonical port :${port} is already in use — failing fast to prevent split-brain routing. ${pidHint}`
          );
        }

        reject(error);
      };

      server.once('listening', onListening);
      server.once('error', onError);
      server.listen({ port, host: bindHost, exclusive: true });
    };

    tryListen(preferredPort);
  });
};
