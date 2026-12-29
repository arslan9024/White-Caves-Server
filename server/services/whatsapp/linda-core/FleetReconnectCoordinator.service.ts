// OOP Coordinator for single-flight fleet recovery & telemetry broadcast (AEG-042, AEG-046)
import {
  resolveReconnectDecision,
  type ReconnectDecision,
  type SessionProbeInput,
} from './fleetStateResolver.fp.js';

export interface FleetCoordinatorDeps {
  readonly activeLocks: Set<string>;
  readonly probeDiskAndVault: (
    accountKey: string
  ) => Promise<Omit<SessionProbeInput, 'isLockHeld' | 'nowMs'>>;
  readonly cleanStaleChromiumLocks: (accountKey: string) => Promise<number>;
  readonly restoreLatestSnapshot: (accountKey: string) => Promise<boolean>;
  readonly bootClientSession: (accountKey: string) => Promise<void>;
  readonly persistSimState: (
    accountKey: string,
    patch: { status: string; needsPairing: boolean }
  ) => Promise<void>;
  readonly emitFleetSnapshot: () => Promise<Record<string, unknown>>;
}

export class FleetReconnectCoordinator {
  constructor(private readonly deps: FleetCoordinatorDeps) {}

  public async reconnectAccount(accountKey: string): Promise<ReconnectDecision> {
    const probe = await this.deps.probeDiskAndVault(accountKey);
    const decision = resolveReconnectDecision({
      ...probe,
      nowMs: Date.now(),
      isLockHeld: this.deps.activeLocks.has(accountKey),
    });

    if (decision.action === 'SKIP_LOCKED' || decision.action === 'SKIP_COOLDOWN') {
      return decision;
    }

    // Acquire single-flight mutex before touching disk or Chromium
    this.deps.activeLocks.add(accountKey);

    try {
      await this.deps.persistSimState(accountKey, {
        status: decision.nextStatus,
        needsPairing: decision.needsPairing,
      });

      if (decision.action === 'ESCALATE_PAIRING') {
        this.deps.activeLocks.delete(accountKey);
        return decision;
      }

      await this.deps.cleanStaleChromiumLocks(accountKey);

      if (decision.action === 'RESTORE_VAULT') {
        const restored = await this.deps.restoreLatestSnapshot(accountKey);
        if (!restored) {
          await this.deps.persistSimState(accountKey, {
            status: 'NEEDS_PAIRING',
            needsPairing: true,
          });
          this.deps.activeLocks.delete(accountKey);
          return {
            ...decision,
            action: 'ESCALATE_PAIRING',
            nextStatus: 'NEEDS_PAIRING',
            needsPairing: true,
          };
        }
      }

      // Non-blocking boot so POST /reconnect-all returns immediately with RECOVERING state
      void this.deps.bootClientSession(accountKey).finally(() => {
        this.deps.activeLocks.delete(accountKey);
      });

      return decision;
    } catch (error) {
      this.deps.activeLocks.delete(accountKey);
      throw error;
    }
  }

  public async reconnectAll(accountKeys: readonly string[]): Promise<{
    queuedCount: number;
    processed: string[];
    skipped: Array<{ key: string; reason: string }>;
    [key: string]: unknown;
  }> {
    const processed: string[] = [];
    const skipped: Array<{ key: string; reason: string }> = [];

    for (const key of accountKeys) {
      const decision = await this.reconnectAccount(key);
      if (decision.action.startsWith('SKIP_')) {
        skipped.push({ key, reason: decision.reason });
      } else {
        processed.push(key);
      }
    }

    // Single canonical snapshot (eliminates duplicate data.snapshot nesting)
    const snapshot = await this.deps.emitFleetSnapshot();
    return {
      queuedCount: processed.length,
      processed,
      skipped,
      ...snapshot,
    };
  }
}
