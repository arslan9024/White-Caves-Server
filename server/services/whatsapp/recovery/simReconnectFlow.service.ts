/**
 * @file server/services/whatsapp/recovery/simReconnectFlow.service.ts
 * @description Dedicated OOP flow for /:simId/reconnect: lock cleanup, vault-first restore, and awaited pool connect.
 * @governance AEG-042 (< 350 lines), AEG-046 (OOP service), AEG-047 (Strict TypeScript)
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { LINDA_SESSIONS_PATH } from '../../../config/env.js';
import { lindaMultiSimPool } from '../LindaMultiSimPoolService.js';
import { loadPoolAccountsConfig } from '../lindaPoolAccountsConfig.js';
import { WhatsAppEngineStatus } from '../WhatsAppEngine.js';
import { fleetStateBroadcaster } from '../fleetStateBroadcaster.service.js';
import { emitFleetSocketEvent } from '../fleet/fleetTelemetryBroadcaster.service.js';
import { db as prisma } from '../../../db.js';
import {
  maskPhoneNumber,
  normalizeTarExtractionRoot,
  validateLocalAuthIntegrity,
} from '../sessionRecovery.service.js';
import {
  CANONICAL_AUTH_ROOT_DIR,
  CANONICAL_BACKUPS_ROOT_DIR,
  SOVEREIGN_MASTER_SIM_INDEX,
} from '../fleet/fleetRoles.constants.js';
import { isReservedUnderReviewDigits } from '../fleet/fleetCanonicalIndex.fp.js';
import { fleetRolePolicyService } from '../fleet/fleetRolePolicy.service.js';
import { isSimUnderReview } from '../fleet/fleetTelemetryPayload.fp.js';
import { sessionVaultService } from './sessionVault.service.js';
import { verifyAuthBackupSnapshot } from './authBackupVerifier.service.js';
import { cleanSessionLocks } from './simProcessGuard.service.js';
import { resolveCanonicalSessionId } from './sessionIdCodec.fp.js';
import { resolveVaultKeyForSim } from './vaultAliasResolver.fp.js';
import { promoteSimReadyState } from '../promoteSimReadyState.js';
import { FLEET_MASTER_SESSION_ID } from '../fleet.constants.js';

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
  reasonCode?: string;
}

const CONNECT_WAIT_MS = 30_000;

export class SimReconnectFlowService {
  public async reconnectFromVault(
    simId: string,
    forceNewPairing: boolean,
  ): Promise<SimReconnectResult> {
    const sessionId = resolveCanonicalSessionId(simId);
    const bareSimId = simId.replace(/^session-/, '');
    const isMasterAlias =
      bareSimId === `sim-${SOVEREIGN_MASTER_SIM_INDEX}` ||
      sessionId === `session-sim-${SOVEREIGN_MASTER_SIM_INDEX}`;
    const configured = loadPoolAccountsConfig().find(
      (a) =>
        a.id === simId ||
        a.id === bareSimId ||
        a.sessionId === sessionId ||
        (a.simIndex !== undefined &&
          (`sim-${a.simIndex}` === bareSimId || `session-sim-${a.simIndex}` === sessionId)) ||
        (isMasterAlias && (a.role === 'master' || a.simTier === 'PRIMARY_MASTER_CLOSER')),
    );
    const account =
      lindaMultiSimPool.findAccount(simId) ??
      lindaMultiSimPool.findAccount(bareSimId) ??
      (configured?.phoneNumber ? lindaMultiSimPool.findAccount(configured.phoneNumber) : undefined);
    const resolvedPhone = account?.phoneNumber ?? configured?.phoneNumber ?? null;
    const digits = normalizeDigits(resolvedPhone ?? sessionId);
    const maskedSim = maskLast4(resolvedPhone ?? bareSimId);

    if (
      isReservedUnderReviewDigits(resolvedPhone ?? simId) ||
      isSimUnderReview(resolvedPhone ?? simId) ||
      fleetRolePolicyService.isSimUnderReviewSync(resolvedPhone ?? bareSimId)
    ) {
      return {
        simId: maskedSim,
        mode: 'NEEDS_PAIRING',
        status: 'DISCONNECTED',
        locksCleaned: 0,
        restoredFromVault: false,
      };
    }

    const alreadyConnected = lindaMultiSimPool
      .listPoolAccounts()
      .some(
        (la) =>
          la.isConnected &&
          ((digits && normalizeDigits(la.phoneNumber) === digits) ||
            la.id === simId ||
            la.id === bareSimId ||
            la.sessionId === sessionId),
      );
    if (!forceNewPairing && alreadyConnected) {
      return {
        simId: maskedSim,
        mode: 'RESUME_SAVED_SESSION',
        status: 'READY',
        locksCleaned: 0,
        restoredFromVault: false,
      };
    }

    const authRoot = path.resolve(
      process.cwd(),
      process.env.WWEBJS_AUTH_ROOT || CANONICAL_AUTH_ROOT_DIR,
    );
    const backupsRoot = path.resolve(
      process.cwd(),
      process.env.WWEBJS_BACKUPS_ROOT || CANONICAL_BACKUPS_ROOT_DIR,
    );
    const canonicalSimIdx =
      configured?.simIndex ??
      account?.simIndex ??
      (isMasterAlias ? SOVEREIGN_MASTER_SIM_INDEX : null);
    const canonicalAuthSessionId =
      canonicalSimIdx !== null ? `session-sim-${canonicalSimIdx}` : sessionId;
    const canonicalSessionDir = path.resolve(authRoot, sessionId);
    const canonicalAuthSessionDir = path.resolve(authRoot, canonicalAuthSessionId);
    const legacySessionDir = path.resolve(LINDA_SESSIONS_PATH, sessionId);

    const pool = lindaMultiSimPool as unknown as {
      destroySimClient?: (id: string) => Promise<void>;
    };
    try {
      await pool.destroySimClient?.(resolvedPhone ?? simId);
    } catch {
      // Best-effort worker teardown before touching session files
    }

    const emitStage = (stage: string, message: string, progressPct: number): void => {
      emitFleetSocketEvent('whatsapp:session:stage', {
        simId,
        sessionId,
        stage,
        message,
        progressPct,
      });
    };

    emitStage('LOCK_CLEANUP', 'Cleaning stale session locks…', 15);
    const locksCleaned =
      cleanSessionLocks(canonicalSessionDir) +
      (canonicalAuthSessionDir !== canonicalSessionDir ? cleanSessionLocks(canonicalAuthSessionDir) : 0) +
      (legacySessionDir !== canonicalSessionDir && legacySessionDir !== canonicalAuthSessionDir
        ? cleanSessionLocks(legacySessionDir)
        : 0);

    emitStage('VAULT_RESTORE', 'Checking vault & LocalAuth integrity…', 35);
    const availableBackupKeys = fs.existsSync(backupsRoot) ? fs.readdirSync(backupsRoot) : [];
    const aliasHit = resolveVaultKeyForSim({
      simId,
      sessionId: account?.sessionId ?? configured?.sessionId ?? sessionId,
      phoneE164: resolvedPhone,
      maskedMsisdn: maskedSim,
      availableBackupKeys,
    });
    const rawLookupKey = aliasHit.resolvedKey && !aliasHit.resolvedKey.includes('*')
      ? `session-${aliasHit.resolvedKey.replace(/^session-/, '')}`
      : sessionId;
    const vaultLookupId = rawLookupKey.includes('*') ? sessionId : rawLookupKey;
    const vault = vaultLookupId.includes('*')
      ? { hasLatest: false, hasPrevious: false, hasGolden: false, latest: null, previous: null, golden: null }
      : sessionVaultService.getVaultStatus(vaultLookupId);
    const phoneVault = digits ? sessionVaultService.getVaultStatus(`session-${digits}`) : null;
    const backup = verifyAuthBackupSnapshot(vaultLookupId);
    const canonicalTarExists =
      fs.existsSync(path.join(backupsRoot, `${bareSimId}.tar.gz`)) ||
      (canonicalSimIdx !== null && fs.existsSync(path.join(backupsRoot, `sim-${canonicalSimIdx}.tar.gz`)));
    const hasCanonicalAuthDefault =
      fs.existsSync(path.join(canonicalAuthSessionDir, 'Default')) ||
      fs.existsSync(path.join(canonicalSessionDir, 'Default'));
    const hasValidSnapshot = Boolean(
      vault.hasLatest ||
        vault.hasPrevious ||
        vault.hasGolden ||
        phoneVault?.hasLatest ||
        phoneVault?.hasPrevious ||
        phoneVault?.hasGolden ||
        backup.exists ||
        canonicalTarExists ||
        hasCanonicalAuthDefault ||
        aliasHit.resolvedKey,
    );

    if (forceNewPairing || !hasValidSnapshot) {
      return {
        simId: maskedSim,
        mode: 'NEEDS_PAIRING',
        status: 'NEEDS_PAIRING',
        locksCleaned,
        restoredFromVault: false,
      };
    }

    if (!hasCanonicalAuthDefault && canonicalTarExists) {
      const tarCandidates = [
        path.join(backupsRoot, `${bareSimId}.tar.gz`),
        ...(canonicalSimIdx !== null
          ? [path.join(backupsRoot, `sim-${canonicalSimIdx}.tar.gz`)]
          : []),
      ];
      const tarPath = tarCandidates.find((p) => fs.existsSync(p));
      if (tarPath) {
        fs.mkdirSync(authRoot, { recursive: true });
        execFileSync('tar', ['-xzf', tarPath, '-C', authRoot], { stdio: 'ignore' });
        normalizeTarExtractionRoot(authRoot, canonicalAuthSessionId, [
          sessionId,
          digits ? `session-${digits}` : '',
          FLEET_MASTER_SESSION_ID,
        ]);
      }
    }

    const authIntegrity = validateLocalAuthIntegrity(canonicalAuthSessionDir);
    if (!authIntegrity.valid && backup.exists) {
      const tarFallback = path.join(backupsRoot, `${bareSimId}.tar.gz`);
      if (fs.existsSync(tarFallback)) {
        execFileSync('tar', ['-xzf', tarFallback, '-C', authRoot], { stdio: 'ignore' });
        normalizeTarExtractionRoot(authRoot, canonicalAuthSessionId, [
          sessionId,
          digits ? `session-${digits}` : '',
          FLEET_MASTER_SESSION_ID,
        ]);
      }
    }

    const connectTarget = resolvedPhone ?? simId;
    lindaMultiSimPool.clearSimErrorCooldown(connectTarget);

    emitStage('CHROMIUM_LAUNCH', 'Launching WhatsApp session…', 60);
    let connectError: string | null = null;
    await Promise.race([
      lindaMultiSimPool.connectAccount(connectTarget).catch((err) => {
        connectError = err instanceof Error ? err.message : String(err);
      }),
      new Promise<void>((resolve) => setTimeout(resolve, CONNECT_WAIT_MS)),
    ]);

    const live = lindaMultiSimPool
      .listPoolAccounts()
      .find(
        (la) =>
          (digits && normalizeDigits(la.phoneNumber) === digits) ||
          la.id === simId ||
          la.id === bareSimId ||
          la.sessionId === sessionId ||
          la.sessionId === canonicalAuthSessionId,
      );

    try {
      fleetStateBroadcaster.broadcastSnapshot('reconnect');
    } catch {
      // Best-effort live broadcast
    }

    const engineStatus = live?.engineStatus;
    if (
      engineStatus === WhatsAppEngineStatus.PAIRING_REQUIRED ||
      engineStatus === WhatsAppEngineStatus.UNPAIRED ||
      live?.qrAvailable
    ) {
      try {
        await prisma.whatsAppFleetSim.updateMany({
          where: { OR: [{ simId }, { simId: bareSimId }, { simId: canonicalAuthSessionId }] },
          data: { status: 'NEEDS_PAIRING' },
        });
      } catch {
        // Best-effort Prisma atomic update
      }
      emitStage('FALLBACK_PAIRING', 'Session requires fresh pairing', 100);
      emitFleetSocketEvent('whatsapp:fleet:fallback-pairing', {
        simId,
        maskedNumber: maskPhoneNumber(resolvedPhone ?? bareSimId),
        autoOpenDrawer: true,
      });
      return {
        simId: maskedSim,
        mode: 'NEEDS_PAIRING',
        status: 'NEEDS_PAIRING',
        locksCleaned,
        restoredFromVault: false,
      };
    }

    const canonicalSimId = canonicalSimIdx !== null ? `sim-${canonicalSimIdx}` : bareSimId;
    if (live?.isConnected) {
      await promoteSimReadyState(isMasterAlias ? FLEET_MASTER_SESSION_ID : canonicalSimId);
      emitStage('READY', 'WhatsApp Web connected and READY', 100);
      return {
        simId: maskedSim,
        mode: 'RESUME_SAVED_SESSION',
        status: 'READY',
        locksCleaned,
        restoredFromVault: true,
      };
    }

    const reasonCode = connectError ? 'CONNECT_ERROR' : 'RECONNECT_TIMEOUT';
    const failMsg = connectError
      ? `Reconnect failed (${connectError}) — pairing required`
      : 'Reconnect timed out after 30s — pairing required';
    emitStage('FALLBACK_PAIRING', failMsg, 100);
    emitFleetSocketEvent('whatsapp:fleet:update', {
      simId: canonicalSimId,
      sessionId,
      status: 'NEEDS_PAIRING',
      deviceLinked: false,
      reasonCode,
      updatedAt: new Date().toISOString(),
    });
    return {
      simId: maskedSim,
      mode: 'NEEDS_PAIRING',
      status: 'NEEDS_PAIRING',
      locksCleaned,
      restoredFromVault: false,
      reasonCode,
    };
  }
}

export const simReconnectFlowService = new SimReconnectFlowService();
