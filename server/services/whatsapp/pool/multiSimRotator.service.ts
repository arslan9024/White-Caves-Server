import { createLogger } from '../../../utils/logger.js';
import {
  resolveSimSlotIndex,
  sortFleetByPhoneDigits,
} from '../fleet/fleetCanonicalIndex.fp.js';
import { applyJitter20Percent } from '../guards/gstScheduleGuard.fp.js';

const log = createLogger('MultiSimRotator');

export type SimHealthStatus = 'READY' | 'CONNECTED' | 'UNDER_REVIEW' | 'DISCONNECTED' | 'PAUSED';

export interface PoolAccountConfig {
  phoneDigits: string;
  hourlyLimit: number;
  status: SimHealthStatus;
  sendsThisHour: number;
  inFlightSends: number;
}

/**
 * Multi-SIM Rotator enforcing hourlyLimit sync, UNDER_REVIEW hard-blocking,
 * jittered pre-teardown drain, and surfaced registerPairedSim errors.
 * Keyed strictly by `phoneDigits` with slot order resolved via `findIndex(phoneDigits)`.
 */
export class MultiSimRotatorService {
  private readonly accounts = new Map<string, PoolAccountConfig>();

  public syncPoolAccount(config: PoolAccountConfig): void {
    this.accounts.set(config.phoneDigits, { ...config });
  }

  public getOrderedAccounts(): PoolAccountConfig[] {
    return sortFleetByPhoneDigits([...this.accounts.values()]);
  }

  public getSlotIndex(phoneDigits: string): number {
    return resolveSimSlotIndex(this.getOrderedAccounts(), phoneDigits);
  }

  public getMaxHourlySends(phoneDigits: string): number {
    return this.accounts.get(phoneDigits)?.hourlyLimit ?? 0;
  }

  public getBestConnectedEngine(): PoolAccountConfig | null {
    const ordered = this.getOrderedAccounts();
    const eligible = ordered.filter(
      (acc) =>
        (acc.status === 'READY' || acc.status === 'CONNECTED') &&
        acc.sendsThisHour < acc.hourlyLimit
    );
    if (eligible.length === 0) return null;
    eligible.sort((a, b) => {
      if (a.sendsThisHour !== b.sendsThisHour) {
        return a.sendsThisHour - b.sendsThisHour;
      }
      return (
        ordered.findIndex((item) => item.phoneDigits === a.phoneDigits) -
        ordered.findIndex((item) => item.phoneDigits === b.phoneDigits)
      );
    });
    return eligible[0] ?? null;
  }

  public getClient(phoneDigits: string): PoolAccountConfig | null {
    const acc = this.accounts.get(phoneDigits);
    if (!acc || acc.status === 'UNDER_REVIEW') {
      if (acc?.status === 'UNDER_REVIEW') {
        log.warn(`Blocked getClient for ${phoneDigits}: SIM is UNDER_REVIEW`);
      }
      return null;
    }
    return acc;
  }

  public async teardownOffShiftSim(
    phoneDigits: string,
    teardownFn: () => Promise<void>,
    baseDrainMs = 1500
  ): Promise<void> {
    const acc = this.accounts.get(phoneDigits);
    if (acc && acc.inFlightSends > 0) {
      const drainMs = applyJitter20Percent(baseDrainMs);
      log.info(`Draining ${acc.inFlightSends} in-flight sends for ${phoneDigits} (${drainMs}ms)`);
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
      log.error(`registerPairedSim failed for ${config.phoneDigits}: ${message}`);
      return { ok: false, error: message };
    }
  }
}

export const multiSimRotatorService = new MultiSimRotatorService();
