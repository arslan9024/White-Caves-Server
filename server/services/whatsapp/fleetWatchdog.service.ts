/**
 * fleetWatchdog.service.ts — 2-strike consecutive probe failure rule, immediate
 * DEGRADED outbound pause, tiered escalation (Tier 1 soft reload -> Tier 2 clean
 * recycle -> Tier 3 SHA-256 vault restore -> Tier 4 NEEDS_PAIRING), quiet-hours
 * rolling recycle (>18h uptime), and 5-minute post-recovery dispatch ramp.
 * AEG-042 (<350 lines) | AEG-046 (Stateful *.service.ts)
 */

import { buildStaggeredBootSchedule, computeProbationQuota } from './fleetResilience.fp.js';
import { maskPhoneForLogs } from './pairingHelpers.fp.js';
import { SessionVaultService } from './recovery/sessionVault.service.js';
import {
  runActiveHeartbeatProbe,
  type HeartbeatProbeTarget,
} from './fleetHeartbeatProbe.fp.js';
import { restoreWithThreeGenFallback } from './sessionVaultIntegrity.service.js';
import { fleetStateBroadcaster } from './fleetStateBroadcaster.service.js';

export const RECOVERY_RAMP_MS = 5 * 60_000;
export const QUIET_HOURS_UPTIME_THRESHOLD_MS = 18 * 3_600_000;

export interface WatchdogSimRecord {
  readonly phoneDigits: string;
  readonly phone: string;
  readonly status: 'READY' | 'PROBATION' | 'UNDER_REVIEW' | 'NEEDS_REPAIR' | 'DEGRADED' | 'NEEDS_PAIRING';
  readonly healthScore: number;
  readonly pairedAtIso: string;
}

export interface WatchdogClientPort extends HeartbeatProbeTarget {
  reloadPage?(): Promise<void>;
  destroy(): Promise<void>;
  relaunch?(): Promise<boolean>;
}

export type WatchdogOutcome =
  | 'HEALTHY'
  | 'STRIKE_1_WARNING'
  | 'RECOVERED_TIER_1'
  | 'RECOVERED_TIER_2'
  | 'RECOVERED_TIER_3'
  | 'NEEDS_PAIRING';

export class FleetWatchdogService {
  private readonly consecutiveStrikes = new Map<string, number>();
  private readonly degradedSims = new Set<string>();
  private readonly recoveryRampUntilMs = new Map<string, number>();

  constructor(private readonly vaultService = new SessionVaultService()) {}

  public getVaultStatusReport(sims: readonly WatchdogSimRecord[]) {
    return sims.map((sim) => {
      const probation = computeProbationQuota(sim.pairedAtIso);
      const snapshots = (this.vaultService as { listSnapshots?: (id: string) => Array<{ createdAtIso?: string }> }).listSnapshots?.(sim.phoneDigits) ?? [];
      const latest = snapshots[0] ?? null;
      return {
        phoneDigits: sim.phoneDigits,
        maskedPhone: maskPhoneForLogs(sim.phone),
        status: sim.status,
        healthScore: sim.healthScore,
        probationMode: probation.mode,
        probationEndsAtIso: probation.endsAtIso,
        hasVaultBackup: latest !== null,
        lastVaultBackupIso: latest?.createdAtIso ?? null,
      };
    });
  }

  public getStaggeredBootQueue(sims: readonly WatchdogSimRecord[], intervalMs = 12_000) {
    const bootable = sims
      .filter((s) => s.status === 'READY' || s.status === 'PROBATION')
      .map((s) => s.phoneDigits);
    return buildStaggeredBootSchedule(bootable, intervalMs);
  }

  public isDispatchPaused(phoneDigits: string): boolean {
    return this.degradedSims.has(phoneDigits);
  }

  public getDispatchRampMultiplier(phoneDigits: string, nowMs = Date.now()): number {
    if (this.degradedSims.has(phoneDigits)) return 0;
    const until = this.recoveryRampUntilMs.get(phoneDigits);
    if (!until || nowMs >= until) return 1;
    const elapsed = RECOVERY_RAMP_MS - (until - nowMs);
    return Math.max(0.2, Math.min(1, elapsed / RECOVERY_RAMP_MS));
  }

  public shouldQuietHoursRecycle(
    uptimeMs: number,
    localHour: number,
    quietStartHour = 2,
    quietEndHour = 5,
  ): boolean {
    return (
      uptimeMs >= QUIET_HOURS_UPTIME_THRESHOLD_MS &&
      localHour >= quietStartHour &&
      localHour < quietEndHour
    );
  }

  private markRecovered(phoneDigits: string, nowMs = Date.now()): void {
    this.consecutiveStrikes.set(phoneDigits, 0);
    this.degradedSims.delete(phoneDigits);
    this.recoveryRampUntilMs.set(phoneDigits, nowMs + RECOVERY_RAMP_MS);
  }

  public async probeAndRecover(
    phoneDigits: string,
    client: WatchdogClientPort,
    options: { authRoot?: string; backupRoot?: string; nowMs?: number } = {},
  ): Promise<WatchdogOutcome> {
    const probe = await runActiveHeartbeatProbe(client);
    if (probe.healthy) {
      this.consecutiveStrikes.set(phoneDigits, 0);
      this.degradedSims.delete(phoneDigits);
      return 'HEALTHY';
    }

    const strikes = (this.consecutiveStrikes.get(phoneDigits) ?? 0) + 1;
    this.consecutiveStrikes.set(phoneDigits, strikes);
    if (strikes < 2) {
      return 'STRIKE_1_WARNING';
    }

    // 2-strike rule triggered: immediately pause outbound dispatch
    this.degradedSims.add(phoneDigits);

    // Tier 1: soft page reload
    if (client.reloadPage) {
      try {
        await client.reloadPage();
        const afterT1 = await runActiveHeartbeatProbe(client);
        if (afterT1.healthy) {
          this.markRecovered(phoneDigits, options.nowMs);
          return 'RECOVERED_TIER_1';
        }
      } catch {
        // Escalate to Tier 2
      }
    }

    // Tier 2: clean destroy + relaunch
    try {
      await client.destroy();
      if (client.relaunch && (await client.relaunch())) {
        this.markRecovered(phoneDigits, options.nowMs);
        return 'RECOVERED_TIER_2';
      }
    } catch {
      // Escalate to Tier 3
    }

    // Tier 3: SHA-256 3-generation vault restore + relaunch
    if (options.authRoot && options.backupRoot) {
      const folderName = phoneDigits.startsWith('session-') ? phoneDigits : `session-${phoneDigits}`;
      const targetDir = `${options.authRoot}/${folderName}`;
      const restored = restoreWithThreeGenFallback({
        phoneDigits,
        backupsRoot: options.backupRoot,
        quarantineRoot: `${options.backupRoot}/.wwebjs_auth_quarantine`,
        targetSessionDir: targetDir,
      });
      if (restored.ok && client.relaunch && (await client.relaunch())) {
        this.markRecovered(phoneDigits, options.nowMs);
        return 'RECOVERED_TIER_3';
      }
    }

    // Tier 4: NEEDS_PAIRING
    try {
      fleetStateBroadcaster.broadcastSnapshot('watchdog_tier4_needs_pairing');
    } catch {
      // Best-effort live fleet broadcast
    }
    return 'NEEDS_PAIRING';
  }
}

export const fleetWatchdogService = new FleetWatchdogService();
