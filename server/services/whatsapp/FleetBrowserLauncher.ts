/**
 * FleetBrowserLauncher.ts — Shared Puppeteer/whatsapp-web.js launch wrapper
 * for both `session-master` and secondary fleet SIMs.
 * Validates full sessionId via sessionIdCodec.fp.ts, runs scoped lock hygiene,
 * and emits typed launch diagnostics over Socket.IO.
 * AEG-042 (<350 lines) | AEG-046 (OOP service) | AEG-043-P (Masked logs)
 */

import { cleanScopedSessionLocks } from './chromiumLockHygiene.service.js';
import { createLogger } from '../../utils/logger.js';

const log = createLogger('FleetBrowserLauncher');
import {
  PAIRING_WA_WEB_LOAD_TIMEOUT_MS,
  WA_WEB_MOUNT_SELECTORS,
} from './pairingHandshake.constants.js';
import { resolveSessionRoots } from './sessionPaths.service.js';
import {
  maskSessionIdForLog,
  normalizeSessionId,
  toClientId,
  toSessionDir,
} from './sessionIdCodec.fp.js';

export type FleetLaunchDiagnosticCode =
  | 'INVALID_SESSION_ID'
  | 'BROWSER_LAUNCH_FAILED'
  | 'LAUNCH_OK';

export interface FleetLaunchDiagnosticPayload {
  code: FleetLaunchDiagnosticCode;
  maskedPhone: string;
  sessionId: string;
  recoverable: boolean;
  message?: string;
  timestamp: string;
}

export interface FleetBrowserLaunchDeps {
  authRoot?: string;
  emitDiagnostic?: (event: string, payload: FleetLaunchDiagnosticPayload) => void;
  bootClient: (opts: {
    sessionId: string;
    clientId: string;
    sessionDir: string;
    authTimeoutMs: number;
  }) => Promise<'READY' | 'NEEDS_PAIRING' | 'FAILED'>;
}

export interface FleetBrowserLaunchResult {
  sessionId: string;
  clientId: string;
  maskedPhone: string;
  status: 'READY' | 'NEEDS_PAIRING' | 'FAILED';
  removedLocks: string[];
  errorDetail?: string;
}

const DEFAULT_AUTH_TIMEOUT_MS = 120_000;
const ERROR_DETAIL_MAX_LEN = 180;

export class FleetBrowserLauncher {
  private readonly authRoot: string;

  constructor(private readonly deps: FleetBrowserLaunchDeps) {
    this.authRoot = deps.authRoot ?? resolveSessionRoots().sessionRoot;
  }

  async launch(
    rawSessionId: string,
    authTimeoutMs = DEFAULT_AUTH_TIMEOUT_MS,
  ): Promise<FleetBrowserLaunchResult> {
    let sessionId: string;
    try {
      sessionId = normalizeSessionId(rawSessionId);
    } catch (err: unknown) {
      const masked = maskSessionIdForLog(String(rawSessionId ?? ''));
      const message = err instanceof Error ? err.message : 'Invalid sessionId format';
      this.deps.emitDiagnostic?.('whatsapp:fleet_recovery_error', {
        code: 'INVALID_SESSION_ID',
        maskedPhone: masked,
        sessionId: masked,
        recoverable: true,
        message,
        timestamp: new Date().toISOString(),
      });
      return {
        sessionId: masked,
        clientId: '',
        maskedPhone: masked,
        status: 'FAILED',
        removedLocks: [],
        errorDetail: message,
      };
    }

    const clientId = toClientId(sessionId);
    const sessionDir = toSessionDir(this.authRoot, sessionId);
    const maskedPhone = maskSessionIdForLog(sessionId);
    const hygiene = await cleanScopedSessionLocks(this.authRoot, sessionId);

    try {
      const status = await this.deps.bootClient({
        sessionId,
        clientId,
        sessionDir,
        authTimeoutMs,
      });
      return {
        sessionId,
        clientId,
        maskedPhone,
        status,
        removedLocks: hygiene.removedLocks,
      };
    } catch (err: unknown) {
      const rawMsg = err instanceof Error ? err.message : String(err ?? 'Unknown launch error');
      const errorDetail = `Browser launch failed for ${maskedPhone}: ${rawMsg.slice(0, ERROR_DETAIL_MAX_LEN)}`;
      this.deps.emitDiagnostic?.('whatsapp:fleet_recovery_error', {
        code: 'BROWSER_LAUNCH_FAILED',
        maskedPhone,
        sessionId,
        recoverable: true,
        message: errorDetail,
        timestamp: new Date().toISOString(),
      });
      return {
        sessionId,
        clientId,
        maskedPhone,
        status: 'FAILED',
        removedLocks: hygiene.removedLocks,
        errorDetail,
      };
    }
  }
}

export interface PuppeteerPageLike {
  setRequestInterception(value: boolean): Promise<void>;
  on(
    event: 'request',
    handler: (req: {
      resourceType(): string;
      url?(): string;
      abort(): Promise<void>;
      continue(): Promise<void>;
    }) => void,
  ): void;
  waitForSelector(selector: string, opts: { timeout: number }): Promise<unknown>;
  evaluate<T>(fn: () => Promise<T> | T): Promise<T>;
  reload(opts: { waitUntil: 'domcontentloaded' }): Promise<unknown>;
}

const BLOCKED_RESOURCE_TYPES = new Set(['image', 'media', 'font', 'stylesheet']);
const BLOCKED_TRACKING_SUBSTRINGS = [
  'google-analytics',
  'googletagmanager',
  'doubleclick',
  'facebook.net',
  'sentry.io',
  'hotjar',
  'mixpanel',
];

function isBlockedTrackingUrl(url?: string): boolean {
  if (!url) return false;
  const lower = url.toLowerCase();
  return BLOCKED_TRACKING_SUBSTRINGS.some((token) => lower.includes(token));
}

export async function attachFastWaWebInterception(page: PuppeteerPageLike): Promise<void> {
  await page.setRequestInterception(true);
  page.on('request', (req) => {
    const blocked =
      BLOCKED_RESOURCE_TYPES.has(req.resourceType()) ||
      isBlockedTrackingUrl(typeof req.url === 'function' ? req.url() : undefined);
    if (blocked) {
      void req.abort().catch(() => undefined);
    } else {
      void req.continue().catch(() => undefined);
    }
  });
}

export async function probeWaWebMountWithFallback(
  page: PuppeteerPageLike,
  timeoutMs = PAIRING_WA_WEB_LOAD_TIMEOUT_MS,
): Promise<string> {
  const raceMount = () =>
    Promise.any(
      WA_WEB_MOUNT_SELECTORS.map((sel) =>
        page.waitForSelector(sel, { timeout: timeoutMs }).then(() => sel),
      ),
    );
  try {
    return await raceMount();
  } catch (err) {
    log.warn('Initial WA Web mount race failed, unregistering service workers and reloading', { err });
    await page
      .evaluate(async () => {
        if ('serviceWorker' in navigator) {
          const regs = await navigator.serviceWorker.getRegistrations();
          await Promise.all(regs.map((r) => r.unregister()));
        }
      })
      .catch(() => undefined);
    await page.reload({ waitUntil: 'domcontentloaded' });
    try {
      return await raceMount();
    } catch (err) {
      log.warn('WA Web mount race failed after reload', { err });
      throw new Error('ERR_WA_DOM_TIMEOUT');
    }
  }
}
