/**
 * fleetStateBroadcaster.service.ts — Authoritative Server-Side Fleet Snapshot Broadcaster
 * AEG-042 (<350 lines) | AEG-046 (OOP/FP)
 *
 * Gathers live engine states, pool config, .wwebjs_auth disk profiles, and
 * .wwebjs_auth_backups SHA-256 vault metadata, builds a canonical FleetSnapshotDTO
 * with monotonic seq, and broadcasts `whatsapp:fleet:snapshot` over Socket.IO.
 */

import fs from 'node:fs';
import path from 'node:path';
import { LINDA_SESSIONS_PATH } from '../../config/env.js';
import { resolveSessionRoots } from './sessionPaths.fp.js';
import { getSocketServer } from '../socketServer.js';
import { lindaMultiSimPool, normalizePhoneDigits } from './LindaMultiSimPoolService.js';
import { loadPoolAccountsConfig } from './lindaPoolAccountsConfig.js';
import { sessionVaultService } from './recovery/sessionVault.service.js';
import { fleetProbationService } from './fleet/fleetProbation.service.js';
import { resolveEffectiveSimStatus } from './fleet/fleetTelemetryPayload.fp.js';
import { inspectSimVaultStatus, QUARANTINE_DIR_NAME } from './sessionVaultIntegrity.fp.js';
import {
  buildFleetSnapshot,
  type FleetSnapshotDTO,
  type RawFleetSimSource,
} from './fleetSnapshotBuilder.fp.js';

export class FleetStateBroadcasterService {
  private seq = 0;
  private lastSnapshot: FleetSnapshotDTO | null = null;

  public getLastSnapshot(): FleetSnapshotDTO | null {
    return this.lastSnapshot;
  }

  public collectSources(): RawFleetSimSource[] {
    const liveAccounts = lindaMultiSimPool.listPoolAccounts();
    const configured = loadPoolAccountsConfig();
    const backupRoot = resolveSessionRoots(path.resolve(LINDA_SESSIONS_PATH, '..')).backupRoot;
    const quarantineRoot = path.resolve(LINDA_SESSIONS_PATH, '..', QUARANTINE_DIR_NAME);

    const sources: RawFleetSimSource[] = configured.map((acc) => {
      const digits = normalizePhoneDigits(acc.phoneNumber);
      const isMaster = digits === '971505760056' || acc.sessionId === 'session-master';
      const sessionId = acc.sessionId || (isMaster ? 'session-master' : `session-${digits}`);
      const live = liveAccounts.find((la) => normalizePhoneDigits(la.phoneNumber) === digits);
      const inCooldown = lindaMultiSimPool.isSimInCooldown(acc.phoneNumber);
      const baseStatus = !inCooldown && live?.isConnected ? 'READY' : 'DISCONNECTED';
      const status = resolveEffectiveSimStatus(acc.phoneNumber, baseStatus);
      const probState = fleetProbationService.getSimState(
        acc.phoneNumber,
        status === 'UNDER_REVIEW' ? 'UNDER_REVIEW' : 'STANDARD',
      );

      const sessionDir = path.resolve(LINDA_SESSIONS_PATH, sessionId);
      const hasDiskProfile = fs.existsSync(sessionDir);
      const hasSingletonLock = hasDiskProfile && fs.existsSync(path.join(sessionDir, 'SingletonLock'));

      const vault = sessionVaultService.getVaultStatus(sessionId);
      const integrity = inspectSimVaultStatus(backupRoot, quarantineRoot, sessionId);

      return {
        simId: acc.phoneNumber,
        sessionId,
        phoneNumber: acc.phoneNumber,
        role: isMaster ? 'MASTER' : 'SECONDARY',
        status,
        bootStage: status,
        sentToday: probState.sentToday,
        dailyLimit: probState.dailyLimit,
        pacingMode: probState.pacingMode,
        cooldownUntil: inCooldown ? new Date(Date.now() + 5 * 60_000).toISOString() : null,
        hasDiskProfile,
        hasSingletonLock,
        vault: {
          hasGolden: vault.hasGolden,
          hasPrevious: vault.hasPrevious,
          hasLatest: vault.hasLatest,
          checksumValid: Boolean(vault.latest?.sha256 || vault.golden?.sha256),
          quarantined: Boolean((integrity as { quarantined?: boolean })?.quarantined),
          golden: {
            exists: vault.hasGolden,
            sha256: vault.golden?.sha256 ?? null,
            createdAt: vault.golden?.createdAt ?? null,
          },
          previous: {
            exists: vault.hasPrevious,
            sha256: vault.previous?.sha256 ?? null,
            createdAt: vault.previous?.createdAt ?? null,
          },
          latest: {
            exists: vault.hasLatest,
            sha256: vault.latest?.sha256 ?? null,
            createdAt: vault.latest?.createdAt ?? null,
          },
        },
      };
    });

    return sources;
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
    try {
      const sock = getSocketServer() as unknown as {
        emit?: (event: string, payload: unknown) => void;
      } | null;
      sock?.emit?.('whatsapp:fleet:snapshot', snapshot);
    } catch {
      // Socket server may not be initialized in unit tests
    }
    return snapshot;
  }
}

export const fleetStateBroadcaster = new FleetStateBroadcasterService();
