/**
 * FleetMasterBrowserLauncher.ts — Dedicated Puppeteer/whatsapp-web.js launch wrapper.
 * Validates full sessionId via sessionIdCodec.fp.ts, runs scoped lock hygiene,
 * and surfaces structured launch diagnostics without truncating session IDs.
 * AEG-042 (<350 lines) | AEG-046 (OOP service) | AEG-043-P (Masked logs)
 */

import path from 'node:path';
import { cleanScopedSessionLocks } from './chromiumLockHygiene.service.js';
import { resolveSessionRoots } from './sessionPaths.service.js';
import {
  maskSessionIdForLog,
  normalizeSessionId,
  toClientId,
  toSessionDir,
} from './sessionIdCodec.fp.js';

export interface BrowserLaunchDeps {
  authRoot?: string;
  bootClient: (opts: {
    sessionId: string;
    clientId: string;
    sessionDir: string;
    authTimeoutMs: number;
  }) => Promise<'READY' | 'NEEDS_PAIRING' | 'FAILED'>;
}

export interface BrowserLaunchResult {
  sessionId: string;
  clientId: string;
  status: 'READY' | 'NEEDS_PAIRING' | 'FAILED';
  removedLocks: string[];
  errorDetail?: string;
}

export class FleetMasterBrowserLauncher {
  private readonly authRoot: string;

  constructor(private readonly deps: BrowserLaunchDeps) {
    this.authRoot = deps.authRoot ?? resolveSessionRoots().sessionRoot;
  }

  async launch(rawSessionId: string, authTimeoutMs = 120_000): Promise<BrowserLaunchResult> {
    const sessionId = normalizeSessionId(rawSessionId);
    const clientId = toClientId(sessionId);
    const sessionDir = toSessionDir(this.authRoot, sessionId);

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
        status,
        removedLocks: hygiene.removedLocks,
      };
    } catch (err: unknown) {
      const rawMsg = err instanceof Error ? err.message : String(err ?? 'Unknown launch error');
      const masked = maskSessionIdForLog(sessionId);
      return {
        sessionId,
        clientId,
        status: 'FAILED',
        removedLocks: hygiene.removedLocks,
        errorDetail: `Browser launch failed for ${masked}: ${rawMsg.slice(0, 180)}`,
      };
    }
  }
}
