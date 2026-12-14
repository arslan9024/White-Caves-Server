// server/services/whatsapp/fleetWatchdog.service.ts (< 350 lines | AEG-042, AEG-043-P & AEG-046)
import { buildStaggeredBootSchedule, computeProbationQuota } from './fleetResilience.fp';
import { maskPhoneForLogs } from './pairingHelpers.fp';
import { SessionTeardownService } from './sessionTeardown.service';
import { SessionVaultService } from './sessionVault.service';

export interface WatchdogSimRecord {
  readonly simId: string;
  readonly phone: string;
  readonly status: 'READY' | 'PROBATION' | 'UNDER_REVIEW' | 'NEEDS_REPAIR';
  readonly healthScore: number;
  readonly pairedAtIso: string;
}

export interface WatchdogClientPort {
  getState(): Promise<string | null>;
  reloadPage?(): Promise<void>;
  destroy(): Promise<void>;
}

export interface VaultStatusItem {
  readonly simId: string;
  readonly maskedPhone: string;
  readonly status: WatchdogSimRecord['status'];
  readonly healthScore: number;
  readonly probationMode: 'PROBATION_2X_STRICT' | 'STANDARD';
  readonly probationEndsAtIso: string;
  readonly hasVaultBackup: boolean;
  readonly lastVaultBackupIso: string | null;
}

export class FleetWatchdogService {
  constructor(
    private readonly vaultService = new SessionVaultService(),
    private readonly teardownService = new SessionTeardownService()
  ) {}

  public getStaggeredBootQueue(sims: readonly WatchdogSimRecord[], intervalMs = 12_000) {
    const bootable = sims
      .filter((s) => s.status === 'READY' || s.status === 'PROBATION')
      .map((s) => s.simId);
    return buildStaggeredBootSchedule(bootable, intervalMs);
  }

  public async probeAndRecover(
    simId: string,
    client: WatchdogClientPort
  ): Promise<'HEALTHY' | 'RECOVERED_TIER_1' | 'RECOVERED_TIER_2' | 'NEEDS_REPAIR'> {
    try {
      const state = await client.getState();
      if (state === 'CONNECTED') return 'HEALTHY';
    } catch {
      // Fall through to tiered recovery
    }

    // Tier 1: page reload
    if (client.reloadPage) {
      try {
        await client.reloadPage();
        const state = await client.getState();
        if (state === 'CONNECTED') return 'RECOVERED_TIER_1';
      } catch {
        // Escalate to Tier 2
      }
    }

    // Tier 2: teardown + vault restore
    await this.teardownService.teardown(simId, client);
    const restored = await this.vaultService.restoreIfNeeded(simId);
    return restored ? 'RECOVERED_TIER_2' : 'NEEDS_REPAIR';
  }

  public getVaultStatusReport(sims: readonly WatchdogSimRecord[]): readonly VaultStatusItem[] {
    return sims.map((sim) => {
      const probation = computeProbationQuota(sim.pairedAtIso);
      const snapshots = this.vaultService.listSnapshots(sim.simId);
      const latest = snapshots[0] ?? null;
      return {
        simId: sim.simId,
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
}
