/**
 * fleetStateBroadcaster.service.ts — Authoritative Server-Side Fleet Snapshot Broadcaster
 * AEG-042 (<350 lines) | AEG-043-P (Masked MSISDNs) | AEG-046 (OOP/FP)
 *
 * Gathers live engine states, pool config, FleetRolePolicyService metadata,
 * canonical .wwebjs_auth/session-sim-<N> disk profiles, and
 * .wwebjs_auth_backups/sim-<N>.tar.gz + .sha256 / .quarantine metadata
 * (falling back to LINDA_SESSIONS_PATH only for unmigrated legacy IDs),
 * builds an AEG-043-P masked FleetSnapshotDTO, and broadcasts `whatsapp:fleet:snapshot`.
 */

import fs from 'node:fs';
import path from 'node:path';
import { createLogger } from '../../utils/logger.js';
import { LINDA_SESSIONS_PATH } from '../../config/env.js';
import { resolveSessionRoots } from './sessionPaths.service.js';
import { emitFleetSocketEvent } from './fleet/fleetTelemetryBroadcaster.service.js';
import { lindaMultiSimPool, normalizePhoneDigits } from './LindaMultiSimPoolService.js';
import { getAllWhatsAppEngines } from './engine/whatsAppEngineRegistry.js';
import { loadPoolAccountsConfig } from './lindaPoolAccountsConfig.js';
import { sessionVaultService } from './recovery/sessionVault.service.js';
import { fleetProbationService } from './fleet/fleetProbation.service.js';
import {
  maskMsisdnAeg043p,
  parseCanonicalSimIndex,
  resolveCanonicalSimPaths,
} from './fleet/fleetCanonicalIndex.fp.js';
import { parseSha256DigestFile } from './fleet/fleetCanonicalSnapshot.service.js';
import { fleetRolePolicyService } from './fleet/fleetRolePolicy.service.js';
import {
  CANONICAL_AUTH_ROOT_DIR,
  CANONICAL_BACKUPS_ROOT_DIR,
  CANONICAL_SESSION_ID_REGEX,
  SOVEREIGN_MASTER_DIGITS,
  SOVEREIGN_MASTER_SIM_INDEX,
} from './fleet/fleetRoles.constants.js';
import { resolveEffectiveSimStatus } from './fleet/fleetTelemetryPayload.fp.js';
import { inspectSimVaultStatus, QUARANTINE_DIR_NAME } from './sessionVaultIntegrity.service.js';
import {
  buildFleetSnapshot,
  type FleetSnapshotDTO,
  type FleetSimVaultDTO,
  type RawFleetSimSource,
} from './fleetSnapshotBuilder.fp.js';
import { FLEET_MASTER_SESSION_ID } from './fleet.constants.js';

const log = createLogger('FleetStateBroadcaster');

function emitSocketSnapshot(snapshot: FleetSnapshotDTO): void {
  emitFleetSocketEvent('whatsapp:fleet:snapshot', snapshot);
  emitFleetSocketEvent('whatsapp:fleet:update', snapshot);
}

function safeGetVaultStatus(sessionId: string) {
  try {
    return sessionVaultService.getVaultStatus(sessionId);
  } catch (err) {
    log.warn('Failed to read vault status', { err, sessionId });
    return { hasGolden: false, hasPrevious: false, hasLatest: false, golden: null, previous: null, latest: null };
  }
}

function readCanonicalBackupTelemetry(
  simIndex: number,
  authRoot: string,
  backupsRoot: string,
  policySha256: string | null,
  policyUpdatedAt: string | null,
): { hasDiskProfile: boolean; hasSingletonLock: boolean; vault: Partial<FleetSimVaultDTO> } {
  const paths = resolveCanonicalSimPaths({ simIndexOrId: simIndex, authRoot, backupsRoot });
  const hasDiskProfile = fs.existsSync(paths.authDir);
  const hasSingletonLock = hasDiskProfile && fs.existsSync(path.join(paths.authDir, 'SingletonLock'));
  const archiveExists = fs.existsSync(paths.archivePath);
  let diskSha256: string | null = null;
  if (fs.existsSync(paths.sha256Path)) {
    try {
      diskSha256 = parseSha256DigestFile(fs.readFileSync(paths.sha256Path, 'utf8'));
    } catch (err) {
      log.warn('Failed to parse canonical sha256 digest', { err, simId: paths.simId, sha256Path: paths.sha256Path });
      diskSha256 = null;
    }
  }
  let archiveCreatedAt: string | null = policyUpdatedAt;
  if (archiveExists) {
    try {
      archiveCreatedAt = fs.statSync(paths.archivePath).mtime.toISOString();
    } catch (err) {
      log.warn('Failed to stat canonical archive', { err, simId: paths.simId, archivePath: paths.archivePath });
    }
  }

  let quarantined = false;
  let quarantineReason: string | null = null;
  if (fs.existsSync(paths.quarantineDir)) {
    try {
      const qFiles = fs
        .readdirSync(paths.quarantineDir)
        .filter((f) => f.startsWith(`${paths.simId}-`) && f.endsWith('.quarantine.json'))
        .sort();
      if (qFiles.length > 0) {
        quarantined = true;
        const latestMetaPath = path.join(paths.quarantineDir, qFiles[qFiles.length - 1]);
        const meta = JSON.parse(fs.readFileSync(latestMetaPath, 'utf8')) as { reason?: string };
        quarantineReason = meta.reason ?? 'QUARANTINED';
      }
    } catch (err) {
      log.warn('Failed to read quarantine metadata', { err, simId: paths.simId, quarantineDir: paths.quarantineDir });
    }
  }

  const latestSha256 = diskSha256 ?? policySha256;
  const hasLatest = (archiveExists && Boolean(diskSha256)) || Boolean(policySha256);
  const emptyGen = { exists: false, sha256: null, createdAt: null };
  return {
    hasDiskProfile,
    hasSingletonLock,
    vault: {
      hasGolden: false,
      hasPrevious: false,
      hasLatest,
      checksumValid: Boolean(latestSha256),
      quarantined,
      quarantineReason,
      golden: { ...emptyGen },
      previous: { ...emptyGen },
      latest: { exists: hasLatest, sha256: latestSha256, createdAt: hasLatest ? archiveCreatedAt : null },
    },
  };
}

export class FleetStateBroadcasterService {
  private seq = 0;
  private lastSnapshot: FleetSnapshotDTO | null = null;

  public getLastSnapshot(): FleetSnapshotDTO | null {
    return this.lastSnapshot;
  }

  public collectSources(): RawFleetSimSource[] {
    const liveAccounts = lindaMultiSimPool.listPoolAccounts();
    const configured = loadPoolAccountsConfig();
    const authRoot = path.resolve(process.cwd(), process.env.WWEBJS_AUTH_ROOT || CANONICAL_AUTH_ROOT_DIR);
    const backupsRoot = path.resolve(process.cwd(), process.env.WWEBJS_BACKUPS_ROOT || CANONICAL_BACKUPS_ROOT_DIR);
    const legacyBackupRoot = resolveSessionRoots(path.resolve(LINDA_SESSIONS_PATH, '..')).backupRoot;
    const legacyQuarantineRoot = path.resolve(LINDA_SESSIONS_PATH, '..', QUARANTINE_DIR_NAME);

    return configured.map((acc) => {
      const digits = normalizePhoneDigits(acc.phoneNumber);
      const policy =
        (acc.simIndex !== undefined ? fleetRolePolicyService.getPolicyBySimSync(acc.simIndex) : null) ??
        fleetRolePolicyService.getPolicyBySimSync(acc.id) ??
        fleetRolePolicyService.getPolicyBySimSync(acc.phoneNumber) ??
        fleetRolePolicyService.getPolicyBySimSync(acc.sessionId);

      const isMaster =
        policy?.simIndex === SOVEREIGN_MASTER_SIM_INDEX ||
        digits === SOVEREIGN_MASTER_DIGITS ||
        acc.sessionId === FLEET_MASTER_SESSION_ID ||
        acc.id === 'sim-0';

      const simIndex =
        policy?.simIndex ??
        acc.simIndex ??
        (isMaster ? SOVEREIGN_MASTER_SIM_INDEX : parseCanonicalSimIndex(acc.id) ?? undefined);

      const sessionId =
        policy?.sessionId ??
        acc.sessionId ??
        (simIndex !== undefined ? `session-sim-${simIndex}` : `session-${digits}`);

      const live = liveAccounts.find((la) => normalizePhoneDigits(la.phoneNumber) === digits);
      const inCooldown = lindaMultiSimPool.isSimInCooldown(acc.phoneNumber);
      const liveEngineStatus = String(live?.engineStatus ?? '').toUpperCase();
      const registryEngineConnected = (getAllWhatsAppEngines() as unknown as Array<Record<string, unknown>>).some((e) => {
        const connected =
          (typeof e.isConnected === 'function' && (e.isConnected as () => boolean)()) ||
          String(e.status ?? '').toUpperCase() === 'READY' ||
          String(e.status ?? '').toUpperCase() === 'CONNECTED';
        if (!connected) return false;
        const cid = typeof e.getClientId === 'function' ? String((e.getClientId as () => string)()) : String(e.clientId ?? '');
        if (!cid) return false;
        if (cid === sessionId || cid === acc.id || (simIndex !== undefined && cid === `sim-${simIndex}`)) return true;
        if (digits && cid.includes(digits)) return true;
        return isMaster && (cid === 'master' || cid === FLEET_MASTER_SESSION_ID || cid === 'sim-0');
      });
      const isLiveConnected = Boolean(
        live?.isConnected ||
          liveEngineStatus === 'READY' ||
          liveEngineStatus === 'CONNECTED' ||
          registryEngineConnected,
      );
      const baseStatus = !inCooldown && isLiveConnected
        ? 'READY'
        : liveEngineStatus === 'PAIRING_REQUIRED' || liveEngineStatus === 'UNPAIRED' || live?.qrAvailable
          ? 'NEEDS_PAIRING'
          : liveEngineStatus === 'AUTHENTICATING'
            ? 'INITIALIZING'
            : liveEngineStatus === 'RECONNECTING'
              ? 'RECOVERING'
              : 'DISCONNECTED';
      const status =
        policy?.approvalStatus === 'UNDER_REVIEW'
          ? 'UNDER_REVIEW'
          : resolveEffectiveSimStatus(acc.phoneNumber, baseStatus);

      const probState = fleetProbationService.getSimState(
        acc.phoneNumber,
        status === 'UNDER_REVIEW' ? 'UNDER_REVIEW' : 'STANDARD',
      );

      let hasDiskProfile = false;
      let hasSingletonLock = false;
      let vaultPayload: Partial<FleetSimVaultDTO>;

      if (simIndex !== undefined && CANONICAL_SESSION_ID_REGEX.test(sessionId)) {
        const canonicalInfo = readCanonicalBackupTelemetry(
          simIndex,
          authRoot,
          backupsRoot,
          policy?.snapshotSha256 ?? null,
          policy?.snapshotUpdatedAt ?? null,
        );
        hasDiskProfile = canonicalInfo.hasDiskProfile;
        hasSingletonLock = canonicalInfo.hasSingletonLock;
        vaultPayload = canonicalInfo.vault;

        // Fallback to phone-keyed .linda-vault/session-<digits> when canonical .wwebjs_auth_backups/sim-<N> has no archive yet
        const phoneSessionId = digits ? `session-${digits}` : null;
        if (!vaultPayload.hasLatest && phoneSessionId) {
          const phoneVault = safeGetVaultStatus(phoneSessionId);
          if (phoneVault.hasLatest || phoneVault.hasPrevious || phoneVault.hasGolden) {
            vaultPayload = {
              ...vaultPayload,
              hasGolden: phoneVault.hasGolden,
              hasPrevious: phoneVault.hasPrevious,
              hasLatest: phoneVault.hasLatest,
              checksumValid: Boolean(phoneVault.latest?.sha256 || phoneVault.golden?.sha256),
              golden: {
                exists: phoneVault.hasGolden,
                sha256: phoneVault.golden?.sha256 ?? null,
                createdAt: phoneVault.golden?.createdAt ?? null,
              },
              previous: {
                exists: phoneVault.hasPrevious,
                sha256: phoneVault.previous?.sha256 ?? null,
                createdAt: phoneVault.previous?.createdAt ?? null,
              },
              latest: {
                exists: phoneVault.hasLatest,
                sha256: phoneVault.latest?.sha256 ?? null,
                createdAt: phoneVault.latest?.createdAt ?? null,
              },
            };
          }
          if (!hasDiskProfile) {
            const phoneAuthDir = path.join(authRoot, phoneSessionId);
            const phoneLindaDir = path.resolve(LINDA_SESSIONS_PATH, phoneSessionId);
            hasDiskProfile = fs.existsSync(phoneAuthDir) || fs.existsSync(phoneLindaDir);
          }
        }
      } else {
        const sessionDir = path.resolve(LINDA_SESSIONS_PATH, sessionId);
        hasDiskProfile = fs.existsSync(sessionDir);
        hasSingletonLock = hasDiskProfile && fs.existsSync(path.join(sessionDir, 'SingletonLock'));
        const legacyVault = safeGetVaultStatus(sessionId);
        const integrity = inspectSimVaultStatus(legacyBackupRoot, legacyQuarantineRoot, sessionId);
        vaultPayload = {
          hasGolden: legacyVault.hasGolden,
          hasPrevious: legacyVault.hasPrevious,
          hasLatest: legacyVault.hasLatest,
          checksumValid: Boolean(legacyVault.latest?.sha256 || legacyVault.golden?.sha256),
          quarantined: Boolean((integrity as { quarantined?: boolean })?.quarantined),
          golden: {
            exists: legacyVault.hasGolden,
            sha256: legacyVault.golden?.sha256 ?? null,
            createdAt: legacyVault.golden?.createdAt ?? null,
          },
          previous: {
            exists: legacyVault.hasPrevious,
            sha256: legacyVault.previous?.sha256 ?? null,
            createdAt: legacyVault.previous?.createdAt ?? null,
          },
          latest: {
            exists: legacyVault.hasLatest,
            sha256: legacyVault.latest?.sha256 ?? null,
            createdAt: legacyVault.latest?.createdAt ?? null,
          },
        };
      }

      return {
        simIndex,
        simId: policy?.simId ?? (simIndex !== undefined ? `sim-${simIndex}` : acc.id),
        sessionId,
        phoneNumber: acc.phoneNumber,
        maskedMsisdn: policy?.maskedMsisdn ?? maskMsisdnAeg043p(acc.phoneNumber),
        label: policy?.displayName ?? acc.displayName,
        role: isMaster ? 'MASTER' : 'SECONDARY',
        roleTier: policy?.roleTier ?? (isMaster ? 'SOVEREIGN_MASTER' : 'HUNTER'),
        approvalStatus:
          status === 'UNDER_REVIEW'
            ? 'UNDER_REVIEW'
            : (policy?.approvalStatus ?? (isMaster ? 'APPROVED' : 'PENDING')),
        status,
        bootStage: status,
        sentToday: probState.sentToday,
        dailyLimit: probState.dailyLimit,
        pacingMode: probState.pacingMode,
        cooldownUntil: inCooldown ? new Date(Date.now() + 5 * 60_000).toISOString() : null,
        ...(inCooldown ? { cooldownUntilMs: Date.now() + 5 * 60_000, retryAfterSeconds: 300 } : {}),
        hasDiskProfile,
        hasSingletonLock,
        vault: vaultPayload,
      };
    });
  }

  public getSnapshot(): FleetSnapshotDTO {
    this.seq += 1;
    const snapshot = buildFleetSnapshot({
      seq: this.seq,
      sources: this.collectSources(),
    });
    this.lastSnapshot = snapshot;
    return snapshot;
  }

  public broadcastSnapshot(_reason?: string): FleetSnapshotDTO {
    const snapshot = this.getSnapshot();
    emitSocketSnapshot(snapshot);
    return snapshot;
  }
}

export const fleetStateBroadcaster = new FleetStateBroadcasterService();
