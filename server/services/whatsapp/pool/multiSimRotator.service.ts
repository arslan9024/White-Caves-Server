import { createLogger } from '../../../utils/logger.js';
import { applyJitter20Percent } from '../guards/gstScheduleGuard.fp.js';

const log = createLogger('MultiSimRotator');

export type SimHealthStatus = 'READY' | 'CONNECTED' | 'UNDER_REVIEW' | 'DISCONNECTED' | 'PAUSED';

export interface PoolAccountConfig {
  simId: string;
  simIndex: number;
  hourlyLimit: number;
  status: SimHealthStatus;
  sendsThisHour: number;
  inFlightSends: number;
}

/**
 * Multi-SIM Rotator enforcing hourlyLimit sync, UNDER_REVIEW hard-blocking,
 * jittered pre-teardown drain, and surfaced registerPairedSim errors.
 */
export class MultiSimRotatorService {
  private readonly accounts = new Map<string, PoolAccountConfig>();

  public syncPoolAccount(config: PoolAccountConfig): void {
    this.accounts.set(config.simId, { ...config });
  }

  public getMaxHourlySends(simId: string): number {
    return this.accounts.get(simId)?.hourlyLimit ?? 0;
  }

  public getBestConnectedEngine(): PoolAccountConfig | null {
    const eligible = [...this.accounts.values()].filter(
      (acc) =>
        (acc.status === 'READY' || acc.status === 'CONNECTED') &&
        acc.sendsThisHour < acc.hourlyLimit
    );
    if (eligible.length === 0) return null;
    eligible.sort((a, b) => a.sendsThisHour - b.sendsThisHour);
    return eligible[0] ?? null;
  }

  public getClient(simId: string): PoolAccountConfig | null {
    const acc = this.accounts.get(simId);
    if (!acc || acc.status === 'UNDER_REVIEW') {
      if (acc?.status === 'UNDER_REVIEW') {
        log.warn(`Blocked getClient for ${simId}: SIM is UNDER_REVIEW`);
      }
      return null;
    }
    return acc;
  }

  public async teardownOffShiftSim(
    simId: string,
    teardownFn: () => Promise<void>,
    baseDrainMs = 1500
  ): Promise<void> {
    const acc = this.accounts.get(simId);
    if (acc && acc.inFlightSends > 0) {
      const drainMs = applyJitter20Percent(baseDrainMs);
      log.info(`Draining ${acc.inFlightSends} in-flight sends for ${simId} (${drainMs}ms)`);
      await new Promise((r) => setTimeout(r, drainMs));
    }
    await teardownFn();
  }

  public async addAccount(
    config: PoolAccountConfig,
    registerPairedSim: (cfg: PoolAccountConfig) => Promise<void>
  ): Promise<{ ok: boolean; error?: string }> {
    try {
      await registerPairedSim(config);
      this.syncPoolAccount(config);
      return { ok: true };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      log.error(`registerPairedSim failed for ${config.simId}: ${message}`);
      return { ok: false, error: message };
    }
  }
}

export const multiSimRotatorService = new MultiSimRotatorService();
