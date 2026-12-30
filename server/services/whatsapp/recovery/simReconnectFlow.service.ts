/**
 * @file server/services/whatsapp/recovery/simReconnectFlow.service.ts
 * @description Dedicated OOP flow for /:phoneDigits/reconnect: lock cleanup, vault-first restore, and awaited pool connect.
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
} from '../fleet/fleetRoles.constants.js';
import {
  isReservedUnderReviewDigits,
  isSovereignMasterPhone,
} from '../fleet/fleetCanonicalIndex.fp.js';
import { fleetRolePolicyService } from '../fleet/fleetRolePolicy.service.js';
import { isSimUnderReview } from '../fleet/fleetTelemetryPayload.fp.js';
import { sessionVaultService } from './sessionVault.service.js';
import { verifyAuthBackupSnapshot } from './authBackupVerifier.service.js';
import { cleanSessionLocks } from './simProcessGuard.service.js';
import {
  resolveCanonicalPhoneDigitsForSession,
  resolveCanonicalSessionId,
} from './sessionIdCodec.fp.js';
import { resolveVaultKeyForSim } from './vaultAliasResolver.fp.js';
import { promoteSimReadyState } from '../promoteSimReadyState.js';
import {
  FLEET_MASTER_PHONE_DIGITS,
  FLEET_MASTER_SESSION_ID,
} from '../fleet.constants.js';

function normalizeDigits(phone: string): string {
  return phone.replace(/\D/g, '');
}

function maskLast4(phone: string): string {
  const d = normalizeDigits(phone);
  return d.length >= 4 ? `***${d.slice(-4)}` : '***0000';
}

export interface SimReconnectResult {
  phoneDigits: string;
  maskedPhone: string;
  mode: 'RESUME_SAVED_SESSION' | 'NEEDS_PAIRING';
  status: 'READY' | 'AUTHENTICATING' | 'DISCONNECTED' | 'NEEDS_PAIRING';
  locksCleaned: number;
  restoredFromVault: boolean;
  reasonCode?: string;
}

const CONNECT_WAIT_MS = 12_000;

export class SimReconnectFlowService {
  public async reconnectFromVault(
    rawPhoneOrSession: string,
    forceNewPairing: boolean,
  ): Promise<SimReconnectResult> {
    const sessionId = resolveCanonicalSessionId(rawPhoneOrSession);
    const canonicalDigits = resolveCanonicalPhoneDigitsForSession(rawPhoneOrSession);
    const isMasterAlias = isSovereignMasterPhone(canonicalDigits, FLEET_MASTER_PHONE_DIGITS);

    const configured = loadPoolAccountsConfig().find(
      (a) =>
        normalizeDigits(a.phoneNumber) === canonicalDigits ||
        a.id === canonicalDigits ||
        a.id === rawPhoneOrSession ||
        a.sessionId === sessionId ||
        (isMasterAlias && (a.role === 'master' || a.simTier === 'PRIMARY_MASTER_CLOSER')),
    );
    const account =
      lindaMultiSimPool.findAccount(canonicalDigits) ??
      lindaMultiSimPool.findAccount(sessionId) ??
      (configured?.phoneNumber ? lindaMultiSimPool.findAccount(configured.phoneNumber) : undefined);

    const resolvedPhone = account?.phoneNumber ?? configured?.phoneNumber ?? null;
    const digits = normalizeDigits(resolvedPhone ?? canonicalDigits) || canonicalDigits;
    const maskedPhone = maskLast4(resolvedPhone ?? digits);

    if (
      isReservedUnderReviewDigits(digits) ||
      isSimUnderReview(digits) ||
      fleetRolePolicyService.isSimUnderReviewSync(digits)
    ) {
      return {
        phoneDigits: digits,
        maskedPhone,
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
          (normalizeDigits(la.phoneNumber) === digits ||
            la.id === digits ||
            la.sessionId === sessionId),
      );
    if (!forceNewPairing && alreadyConnected) {
      await promoteSimReadyState(digits);
      try {
        fleetStateBroadcaster.broadcastSnapshot('reconnect');
      } catch {
        // Best-effort live broadcast
      }
      emitFleetSocketEvent('whatsapp:session:stage', {
        phoneDigits: digits,
        maskedPhone,
        sessionId: `session-${digits}`,
        stage: 'READY',
        message: 'WhatsApp Web connected and READY',
        progressPct: 100,
      });
      return {
        phoneDigits: digits,
        maskedPhone,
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
    const canonicalAuthSessionId = `session-${digits}`;
    const canonicalSessionDir = path.resolve(authRoot, canonicalAuthSessionId);
    const legacySessionDir = path.resolve(LINDA_SESSIONS_PATH, canonicalAuthSessionId);

    const pool = lindaMultiSimPool as unknown as {
      destroySimClient?: (id: string) => Promise<void>;
    };
    try {
      await pool.destroySimClient?.(resolvedPhone ?? digits);
    } catch {
      // Best-effort worker teardown before touching session files
    }

    const emitStage = (stage: string, message: string, progressPct: number): void => {
      emitFleetSocketEvent('whatsapp:session:stage', {
        phoneDigits: digits,
        maskedPhone,
        sessionId: canonicalAuthSessionId,
        stage,
        message,
        progressPct,
      });
    };

    emitStage('LOCK_CLEANUP', 'Cleaning stale session locks…', 15);
    const locksCleaned =
      cleanSessionLocks(canonicalSessionDir) +
      (legacySessionDir !== canonicalSessionDir ? cleanSessionLocks(legacySessionDir) : 0);

    emitStage('VAULT_RESTORE', 'Checking vault & LocalAuth integrity…', 35);
    const availableBackupKeys = fs.existsSync(backupsRoot) ? fs.readdirSync(backupsRoot) : [];
    const aliasHit = resolveVaultKeyForSim({
      phoneDigits: digits,
      sessionId: account?.sessionId ?? configured?.sessionId ?? canonicalAuthSessionId,
      phoneE164: resolvedPhone,
      maskedMsisdn: maskedPhone,
      availableBackupKeys,
    });
    const rawLookupKey =
      aliasHit.resolvedKey && !aliasHit.resolvedKey.includes('*')
        ? `session-${aliasHit.resolvedKey.replace(/^session-/, '').replace(/\.(?:tar\.gz(?:\.sha256)?|sha256)$/i, '')}`
        : canonicalAuthSessionId;
    const vaultLookupId = rawLookupKey.includes('*') ? canonicalAuthSessionId : rawLookupKey;
    const vault = vaultLookupId.includes('*')
      ? { hasLatest: false, hasPrevious: false, hasGolden: false, latest: null, previous: null, golden: null }
      : sessionVaultService.getVaultStatus(vaultLookupId);
    const phoneVault = sessionVaultService.getVaultStatus(canonicalAuthSessionId);
    const backup = verifyAuthBackupSnapshot(vaultLookupId);
    const canonicalTarPath = path.join(backupsRoot, `${digits}.tar.gz`);
    const canonicalTarExists = fs.existsSync(canonicalTarPath);
    const hasCanonicalAuthDefault = fs.existsSync(path.join(canonicalSessionDir, 'Default'));
    const hasValidSnapshot = Boolean(
      vault.hasLatest ||
        vault.hasPrevious ||
        vault.hasGolden ||
        phoneVault.hasLatest ||
        phoneVault.hasPrevious ||
        phoneVault.hasGolden ||
        backup.exists ||
        canonicalTarExists ||
        hasCanonicalAuthDefault ||
        aliasHit.resolvedKey,
    );

    if (forceNewPairing || !hasValidSnapshot) {
      try {
        await prisma.whatsAppFleetSim.updateMany({
          where: { phoneDigits: digits },
          data: { status: 'NEEDS_PAIRING' },
        });
      } catch {
        // Best-effort Prisma atomic update
      }
      try {
        fleetStateBroadcaster.broadcastSnapshot('reconnect');
      } catch {
        // Best-effort live broadcast
      }
      emitStage('FALLBACK_PAIRING', 'Session requires fresh pairing', 100);
      emitFleetSocketEvent('whatsapp:fleet:fallback-pairing', {
        phoneDigits: digits,
        maskedNumber: maskPhoneNumber(resolvedPhone ?? digits),
        autoOpenDrawer: true,
      });
      emitFleetSocketEvent('whatsapp:fleet:update', {
        phoneDigits: digits,
        maskedPhone,
        sessionId: canonicalAuthSessionId,
        status: 'NEEDS_PAIRING',
        deviceLinked: false,
        reasonCode: forceNewPairing ? 'FORCE_FRESH_QR' : 'NO_SAVED_SNAPSHOT',
        updatedAt: new Date().toISOString(),
      });
      return {
        phoneDigits: digits,
        maskedPhone,
        mode: 'NEEDS_PAIRING',
        status: 'NEEDS_PAIRING',
        locksCleaned,
        restoredFromVault: false,
      };
    }

    if (!hasCanonicalAuthDefault && canonicalTarExists) {
      fs.mkdirSync(authRoot, { recursive: true });
      execFileSync('tar', ['-xzf', canonicalTarPath, '-C', authRoot], { stdio: 'ignore' });
      normalizeTarExtractionRoot(authRoot, canonicalAuthSessionId, [
        sessionId,
        FLEET_MASTER_SESSION_ID,
      ]);
    }

    const authIntegrity = validateLocalAuthIntegrity(canonicalSessionDir);
    if (!authIntegrity.valid && backup.exists && canonicalTarExists) {
      execFileSync('tar', ['-xzf', canonicalTarPath, '-C', authRoot], { stdio: 'ignore' });
      normalizeTarExtractionRoot(authRoot, canonicalAuthSessionId, [
        sessionId,
        FLEET_MASTER_SESSION_ID,
      ]);
    }

    const connectTarget = resolvedPhone ?? digits;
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
          normalizeDigits(la.phoneNumber) === digits ||
          la.id === digits ||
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
          where: { phoneDigits: digits },
          data: { status: 'NEEDS_PAIRING' },
        });
      } catch {
        // Best-effort Prisma atomic update
      }
      emitStage('FALLBACK_PAIRING', 'Session requires fresh pairing', 100);
      emitFleetSocketEvent('whatsapp:fleet:fallback-pairing', {
        phoneDigits: digits,
        maskedNumber: maskPhoneNumber(resolvedPhone ?? digits),
        autoOpenDrawer: true,
      });
      return {
        phoneDigits: digits,
        maskedPhone,
        mode: 'NEEDS_PAIRING',
        status: 'NEEDS_PAIRING',
        locksCleaned,
        restoredFromVault: false,
      };
    }

    if (live?.isConnected) {
      await promoteSimReadyState(digits);
      emitStage('READY', 'WhatsApp Web connected and READY', 100);
      return {
        phoneDigits: digits,
        maskedPhone,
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
    try {
      await prisma.whatsAppFleetSim.updateMany({
        where: { phoneDigits: digits },
        data: { status: 'NEEDS_PAIRING' },
      });
    } catch {
      // Best-effort Prisma atomic update
    }
    emitStage('FALLBACK_PAIRING', failMsg, 100);
    emitFleetSocketEvent('whatsapp:fleet:fallback-pairing', {
      phoneDigits: digits,
      maskedNumber: maskPhoneNumber(resolvedPhone ?? digits),
      autoOpenDrawer: true,
    });
    emitFleetSocketEvent('whatsapp:fleet:update', {
      phoneDigits: digits,
      maskedPhone,
      sessionId: canonicalAuthSessionId,
      status: 'NEEDS_PAIRING',
      deviceLinked: false,
      reasonCode,
      updatedAt: new Date().toISOString(),
    });
    return {
      phoneDigits: digits,
      maskedPhone,
      mode: 'NEEDS_PAIRING',
      status: 'NEEDS_PAIRING',
      locksCleaned,
      restoredFromVault: false,
      reasonCode,
    };
  }
}

export const simReconnectFlowService = new SimReconnectFlowService();
