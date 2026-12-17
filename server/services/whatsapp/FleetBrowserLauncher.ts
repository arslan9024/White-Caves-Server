/**
 * FleetBrowserLauncher.ts — Shared Puppeteer/whatsapp-web.js launch wrapper
 * for both `session-master` and secondary fleet SIMs.
 * Validates full sessionId via sessionIdCodec.fp.ts, runs scoped lock hygiene,
 * and emits typed launch diagnostics over Socket.IO.
 * AEG-042 (<350 lines) | AEG-046 (OOP service) | AEG-043-P (Masked logs)
 */

import path from 'node:path';
import { cleanScopedSessionLocks } from './chromiumLockHygiene.fp.js';
import { resolveSessionRoots } from './sessionPaths.fp.js';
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

export class FleetBrowserLauncher {
  private readonly authRoot: string;

  constructor(private readonly deps: FleetBrowserLaunchDeps) {
    this.authRoot = deps.authRoot ?? resolveSessionRoots().sessionRoot;
  }

  async launch(rawSessionId: string, authTimeoutMs = 120_000): Promise<FleetBrowserLaunchResult> {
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
      const errorDetail = `Browser launch failed for ${maskedPhone}: ${rawMsg.slice(0, 180)}`;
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
