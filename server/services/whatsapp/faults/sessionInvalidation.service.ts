import fs from 'node:fs/promises';
import path from 'node:path';
import { maskFaultPayload, type MaskedFaultPayload } from './faultTaxonomy.fp.js';

export interface SessionInvalidationDeps {
  authRootDir?: string;
  retiredRootDir?: string;
  updateSimState?: (phoneDigits: string, state: 'NEEDS_PAIRING') => Promise<void>;
  emitSocket?: (event: string, payload: MaskedFaultPayload & { state: 'NEEDS_PAIRING' }) => void;
}

export interface SessionInvalidationResult {
  ok: boolean;
  status: 'ARCHIVED_AND_NEEDS_PAIRING' | 'NEEDS_PAIRING_NO_SESSION_DIR' | 'ERROR';
  data?: {
    phoneDigits: string;
    archivedTo?: string;
    requiresRelink: true;
  };
  error?: string;
}

const DEFAULT_AUTH_ROOT = path.resolve(process.cwd(), '.wwebjs_auth');
const DEFAULT_RETIRED_ROOT = path.resolve(process.cwd(), '.wwebjs_auth_backups', '.retired');

/**
 * OOP Fault Handler — Phone Logout / Linked Device Limit / Security Check.
 */
export class SessionInvalidationService {
  private readonly authRootDir: string;
  private readonly retiredRootDir: string;
  private readonly updateSimState?: (phoneDigits: string, state: 'NEEDS_PAIRING') => Promise<void>;
  private readonly emitSocket?: (
    event: string,
    payload: MaskedFaultPayload & { state: 'NEEDS_PAIRING' },
  ) => void;

  constructor(deps: SessionInvalidationDeps = {}) {
    this.authRootDir = deps.authRootDir ?? DEFAULT_AUTH_ROOT;
    this.retiredRootDir = deps.retiredRootDir ?? DEFAULT_RETIRED_ROOT;
    this.updateSimState = deps.updateSimState;
    this.emitSocket = deps.emitSocket;
  }

  async handleInvalidation(
    phoneDigits: string,
    reason: string,
    rawPhone?: string | null,
  ): Promise<SessionInvalidationResult> {
    const folder = phoneDigits.startsWith('session-') ? phoneDigits : `session-${phoneDigits}`;
    const sessionDir = path.join(this.authRootDir, folder);
    let archivedTo: string | undefined;

    try {
      const exists = await fs
        .stat(sessionDir)
        .then(() => true)
        .catch(() => false);

      if (exists) {
        await fs.mkdir(this.retiredRootDir, { recursive: true });
        const stamp = new Date().toISOString().replace(/[:.]/g, '-');
        archivedTo = path.join(this.retiredRootDir, `${folder}-${stamp}`);
        await fs.rename(sessionDir, archivedTo);
      }

      if (this.updateSimState) {
        await this.updateSimState(phoneDigits, 'NEEDS_PAIRING');
      }

      const masked = maskFaultPayload(phoneDigits, rawPhone, {
        faultCode: 'SESSION_INVALIDATED',
        requiresRelink: true,
        message: `Session invalidated (${reason}). Relink required.`,
      });

      this.emitSocket?.('whatsapp:fleet:fault', {
        ...masked,
        state: 'NEEDS_PAIRING',
      });

      return {
        ok: true,
        status: archivedTo ? 'ARCHIVED_AND_NEEDS_PAIRING' : 'NEEDS_PAIRING_NO_SESSION_DIR',
        data: {
          phoneDigits,
          archivedTo,
          requiresRelink: true,
        },
      };
    } catch (err) {
      return {
        ok: false,
        status: 'ERROR',
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }
}
