/**
 * @file server/services/whatsapp/recovery/simReconnectFlow.service.ts
 * @description Dedicated OOP flow for /:simId/reconnect: lock cleanup, vault-first restore, and awaited pool connect.
 * @governance AEG-042 (< 350 lines), AEG-046 (OOP service), AEG-047 (Strict TypeScript)
 */

import fs from 'node:fs';
import path from 'node:path';
import { LINDA_SESSIONS_PATH } from '../../../config/env.js';
import { lindaMultiSimPool } from '../LindaMultiSimPoolService.js';
import { sessionVaultService } from './sessionVault.service.js';
import { verifyAuthBackupSnapshot } from './authBackupVerifier.fp.js';

function normalizeDigits(phone: string): string {
  return phone.replace(/\D/g, '');
}

function maskLast4(phone: string): string {
  const d = normalizeDigits(phone);
  return d.length >= 4 ? `***${d.slice(-4)}` : '***0000';
}

export interface SimReconnectResult {
  simId: string;
  mode: 'RESUME_SAVED_SESSION' | 'NEEDS_PAIRING';
  status: 'READY' | 'AUTHENTICATING' | 'DISCONNECTED' | 'NEEDS_PAIRING';
  locksCleaned: number;
  restoredFromVault: boolean;
}

const LOCK_FILES = ['SingletonLock', 'SingletonSocket', 'SingletonCookie'] as const;
const CONNECT_WAIT_MS = 20_000;

export class SimReconnectFlowService {
  public cleanChromiumLocks(sessionId: string): number {
    const sessionDir = path.resolve(LINDA_SESSIONS_PATH, sessionId);
    if (!fs.existsSync(sessionDir)) return 0;
    let cleaned = 0;
    for (const lockFile of LOCK_FILES) {
      const lockPath = path.join(sessionDir, lockFile);
      if (!fs.existsSync(lockPath)) continue;
      try {
        fs.rmSync(lockPath, { force: true });
        cleaned += 1;
      } catch {
        // Best-effort lock cleanup
      }
    }
    return cleaned;
  }

  public async reconnectFromVault(
    simId: string,
    forceNewPairing: boolean,
  ): Promise<SimReconnectResult> {
    const digits = normalizeDigits(simId);
    const sessionId = simId.startsWith('session-') ? simId : `session-${digits}`;
    const locksCleaned = this.cleanChromiumLocks(sessionId);

    const vault = sessionVaultService.getVaultStatus(sessionId);
    const backup = verifyAuthBackupSnapshot(sessionId);
    const hasValidSnapshot = Boolean(
      vault.hasLatest || vault.hasPrevious || vault.hasGolden || backup.exists,
    );

    if (forceNewPairing || !hasValidSnapshot) {
      return {
        simId: maskLast4(simId),
        mode: 'NEEDS_PAIRING',
        status: 'NEEDS_PAIRING',
        locksCleaned,
        restoredFromVault: false,
      };
    }

    lindaMultiSimPool.clearSimErrorCooldown(simId);

    await Promise.race([
      lindaMultiSimPool.connectAccount(simId).catch(() => undefined),
      new Promise<void>((resolve) => setTimeout(resolve, CONNECT_WAIT_MS)),
    ]);

    const live = lindaMultiSimPool
      .listPoolAccounts()
      .find((la) => normalizeDigits(la.phoneNumber) === digits);

    return {
      simId: maskLast4(simId),
      mode: 'RESUME_SAVED_SESSION',
      status: live?.isConnected ? 'READY' : 'AUTHENTICATING',
      locksCleaned,
      restoredFromVault: true,
    };
  }
}

export const simReconnectFlowService = new SimReconnectFlowService();
