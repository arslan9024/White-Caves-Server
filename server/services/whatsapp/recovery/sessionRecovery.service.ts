import { bootSessionWithAutoHeal, type SessionBootResult } from '../sessionBootGuard.service.js';
import { sessionVaultService } from './sessionVault.service.js';
import { maskSessionId, type RecoveryTier } from './sessionVault.fp.js';
import { getSocketServer } from '../../socketServer.js';
import { fleetTelemetryBroadcaster } from '../fleet/fleetTelemetryBroadcaster.service.js';
import type { RecoveryTierEvent } from '../fleet/fleetTelemetryPayload.fp.js';
import { createLogger } from '../../../utils/logger.js';
import { diagnoseDropOff, type DropOffDiagnosis } from '../../nina/ninaIntelligence.js';

const log = createLogger('SessionRecoveryService');

export interface VaultRecoveryResult extends SessionBootResult {
  recoveryTier: RecoveryTier;
  restoredFromSnapshot: boolean;
}

function mapRecoveryTierToEvent(tier: RecoveryTier, status: string): RecoveryTierEvent {
  if (/recovered|ready/i.test(status)) return 'RECOVERED';
  if (/fail|quarantine/i.test(status) || tier === 'QUARANTINED_NEEDS_QR') return 'FAILED';
  if (tier === 'TIER_1_SOFT_RETRY') return 'LOCK_CLEANUP';
  if (tier === 'TIER_2_RESTORE_LATEST') return 'VAULT_RESTORE_GEN1';
  if (tier === 'TIER_3_RESTORE_GOLDEN') return 'VAULT_RESTORE_GEN3';
  return 'STAGGERED_REBOOT';
}

import { normalizePhoneDigits } from '../fleet/fleetCanonicalIndex.fp.js';

function emitRecoveryProgress(sessionId: string, tier: RecoveryTier, status: string): void {
  try {
    const sock = getSocketServer() as unknown as { emit?: (ev: string, data: unknown) => void } | null;
    sock?.emit?.('whatsapp:recovery:progress', {
      sessionId: maskSessionId(sessionId),
      tier,
      status,
      timestamp: new Date().toISOString(),
    });
  } catch {
    // Socket server may not be initialized in unit tests
  }
  const phoneDigits = normalizePhoneDigits(sessionId) ?? sessionId.replace(/^session-/, '');
  fleetTelemetryBroadcaster.emitSessionRecovery({
    phoneDigits,
    tier: mapRecoveryTierToEvent(tier, status),
    detail: status,
  });
}

import { resolveCanonicalIdentity } from '../sessionIdentityCodec.fp.js';
import { windowsChromeReaper } from '../windowsChromeReaper.service.js';

function isExplicitLogoutError(err?: string): boolean {
  if (!err) return false;
  return /LOGOUT|UNPAIRED|logged out/i.test(err);
}

export class SessionRecoveryService {
  private readonly recoveringSessions = new Set<string>();
  private readonly recoveryListeners = new Set<(sessionId: string, recovering: boolean) => void>();
  private readonly campaignRuleAdjustments = new Map<string, DropOffDiagnosis>();

  public getCampaignRuleAdjustments(): Record<string, DropOffDiagnosis> {
    return Object.fromEntries(this.campaignRuleAdjustments.entries());
  }

  public isSessionRecovering(sessionId: string): boolean {
    return this.recoveringSessions.has(sessionId);
  }

  public getRecoveringSessions(): string[] {
    return Array.from(this.recoveringSessions);
  }

  public onRecoveryStateChange(
    listener: (sessionId: string, recovering: boolean) => void
  ): () => void {
    this.recoveryListeners.add(listener);
    return () => {
      this.recoveryListeners.delete(listener);
    };
  }

  public markRecovering(sessionId: string, recovering: boolean): void {
    if (recovering) {
      this.recoveringSessions.add(sessionId);
    } else {
      this.recoveringSessions.delete(sessionId);
    }
    for (const listener of this.recoveryListeners) {
      try {
        listener(sessionId, recovering);
      } catch {
        // Non-fatal listener error
      }
    }
  }

  /**
   * Boots a WhatsApp session with 3-tier self-healing:
   * Tier 1: Lockfile scrub + single soft retry (via bootSessionWithAutoHeal)
   * Tier 2: Restore `latest` snapshot from vault + retry
   * Tier 3: Restore `golden` snapshot from vault + retry
   */
  public async bootWithVaultRecovery(
    sessionId: string,
    sessionDir: string,
    initFn: () => Promise<void>
  ): Promise<VaultRecoveryResult> {
    this.markRecovering(sessionId, true);
    try {
      emitRecoveryProgress(sessionId, 'TIER_1_SOFT_RETRY', 'Booting with lockfile guard');
      const tier1 = await bootSessionWithAutoHeal(sessionId, sessionDir, initFn);
      if (tier1.ok) {
        return { ...tier1, recoveryTier: 'TIER_1_SOFT_RETRY', restoredFromSnapshot: false };
      }

      if (isExplicitLogoutError(tier1.error)) {
        emitRecoveryProgress(sessionId, 'QUARANTINED_NEEDS_QR', 'Explicit logout detected');
        return { ...tier1, recoveryTier: 'QUARANTINED_NEEDS_QR', restoredFromSnapshot: false };
      }

      const vaultStatus = sessionVaultService.getVaultStatus(sessionId);

      if (vaultStatus.hasLatest) {
        try {
          emitRecoveryProgress(sessionId, 'TIER_2_RESTORE_LATEST', 'Reaping locks & restoring latest snapshot');
          const { canonicalFolderName } = resolveCanonicalIdentity(sessionId);
          await windowsChromeReaper.reapAndUnlock(canonicalFolderName);
          await sessionVaultService.restoreSnapshot(sessionId, sessionDir, 'latest');
          await initFn();
          emitRecoveryProgress(sessionId, 'TIER_2_RESTORE_LATEST', 'Recovered from latest snapshot');
          return {
            ok: true,
            sessionId,
            healedLocks: tier1.healedLocks,
            attempts: tier1.attempts + 1,
            recoveryTier: 'TIER_2_RESTORE_LATEST',
            restoredFromSnapshot: true,
          };
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          log.warn(`[${maskSessionId(sessionId)}] Tier 2 latest restore failed: ${msg}`);
        }
      }

      if (vaultStatus.hasGolden) {
        try {
          emitRecoveryProgress(sessionId, 'TIER_3_RESTORE_GOLDEN', 'Restoring golden snapshot');
          await sessionVaultService.restoreSnapshot(sessionId, sessionDir, 'golden');
          await initFn();
          emitRecoveryProgress(sessionId, 'TIER_3_RESTORE_GOLDEN', 'Recovered from golden snapshot');
          return {
            ok: true,
            sessionId,
            healedLocks: tier1.healedLocks,
            attempts: tier1.attempts + 2,
            recoveryTier: 'TIER_3_RESTORE_GOLDEN',
            restoredFromSnapshot: true,
          };
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          log.error(`[${maskSessionId(sessionId)}] Tier 3 golden restore failed: ${msg}`);
        }
      }

      emitRecoveryProgress(sessionId, 'QUARANTINED_NEEDS_QR', 'All recovery tiers exhausted');
      const diagnosis = diagnoseDropOff({
        sessionId,
        recoveryTier: 'QUARANTINED_NEEDS_QR',
        consecutiveUnansweredOutbound: tier1.attempts + 2,
        repeatedTemplateCount: 0,
      });
      this.campaignRuleAdjustments.set(sessionId, diagnosis);
      log.warn(`[${maskSessionId(sessionId)}] Nina drop-off diagnosis: ${diagnosis.rootCause} -> ${diagnosis.campaignRuleAdjustment}`);
      return {
        ...tier1,
        recoveryTier: 'QUARANTINED_NEEDS_QR',
        restoredFromSnapshot: false,
      };
    } finally {
      this.markRecovering(sessionId, false);
    }
  }

  /**
   * Boots multiple SIMs sequentially with a stagger delay to prevent CPU/RAM spikes.
   */
  public async staggeredBootAll(
    tasks: Array<() => Promise<unknown>>,
    staggerMs = 10_000
  ): Promise<void> {
    for (let i = 0; i < tasks.length; i++) {
      await tasks[i]().catch((err) => {
        log.warn(`Staggered boot task ${i + 1} failed: ${err instanceof Error ? err.message : String(err)}`);
      });
      if (i < tasks.length - 1 && staggerMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, staggerMs));
      }
    }
  }
}

export const sessionRecoveryService = new SessionRecoveryService();
