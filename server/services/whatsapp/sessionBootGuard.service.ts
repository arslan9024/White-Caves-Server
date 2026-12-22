import { cleanStaleSessionLocks } from './sessionLockCleaner.service.js';
import { createLogger } from '../../utils/logger.js';

const log = createLogger('SessionBootGuard');

export interface SessionBootResult {
  ok: boolean;
  sessionId: string;
  healedLocks: string[];
  attempts: number;
  error?: string;
}

const LOCK_ERROR_PATTERNS = [
  /browser is already running/i,
  /SingletonLock/i,
  /profile appears to be in use/i,
  /EBUSY/i,
  /EEXIST.*Singleton/i,
];

function isLockRelatedError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return LOCK_ERROR_PATTERNS.some((pattern) => pattern.test(msg));
}

/**
 * Boots a WhatsApp Web session with single-retry auto-heal for stale Chromium locks.
 * Complies with TURING-HARDWARE-FAILFAST-020 (max 2 attempts, no blind retry loops).
 */
export async function bootSessionWithAutoHeal(
  sessionId: string,
  sessionDir: string,
  initFn: () => Promise<void>
): Promise<SessionBootResult> {
  const initialClean = cleanStaleSessionLocks(sessionDir);
  const healedLocks = [...initialClean.cleaned];

  if (initialClean.cleaned.length > 0) {
    log.info(`[${sessionId}] Pre-boot cleaned ${initialClean.cleaned.length} stale lock(s)`);
  }

  try {
    await initFn();
    return { ok: true, sessionId, healedLocks, attempts: 1 };
  } catch (firstErr) {
    if (!isLockRelatedError(firstErr)) {
      const msg = firstErr instanceof Error ? firstErr.message : String(firstErr);
      log.error(`[${sessionId}] Boot failed (non-lock error): ${msg}`);
      return { ok: false, sessionId, healedLocks, attempts: 1, error: msg };
    }

    log.warn(`[${sessionId}] Lock error detected on boot, attempting single auto-heal retry`);
    const retryClean = cleanStaleSessionLocks(sessionDir);
    healedLocks.push(...retryClean.cleaned);

    try {
      await initFn();
      return { ok: true, sessionId, healedLocks, attempts: 2 };
    } catch (secondErr) {
      const msg = secondErr instanceof Error ? secondErr.message : String(secondErr);
      log.error(`[${sessionId}] Boot failed after auto-heal retry: ${msg}`);
      return { ok: false, sessionId, healedLocks, attempts: 2, error: msg };
    }
  }
}
