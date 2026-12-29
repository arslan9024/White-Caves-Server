import { createLogger } from '../../../utils/logger.js';
import { maskPhoneLast4 } from '../fleet/fleetTelemetryPayload.fp.js';
import {
  classifyBootErrorCode,
  shouldAutoHealSim,
} from './watchdogPolicy.fp.js';

const log = createLogger('FleetAutoHealWatchdog');

export interface WatchdogSimEntry {
  phoneDigits: string;
  status: string;
  attemptCount: number;
  lastAttemptAtMs: number;
  isPaused: boolean;
}

export interface WatchdogHooks {
  getSims: () => Promise<WatchdogSimEntry[]>;
  reconnectSim: (phoneDigits: string) => Promise<void>;
  pauseSession: (phoneDigits: string, reason: string) => Promise<void>;
  isLocked: (phoneDigits: string) => boolean;
}

/**
 * Single-flight Auto-Heal Watchdog with post-boot arming, circuit-breaker pause
 * on AUTH_EXPIRED / NEEDS_PAIRING, and graceful stop() drain.
 */
export class FleetAutoHealWatchdogService {
  private isArmed = false;
  private isTicking = false;
  private timer: NodeJS.Timeout | null = null;
  private readonly inFlightReconnects = new Set<Promise<void>>();

  public armAfterBoot(hooks: WatchdogHooks, intervalMs = 30_000): void {
    this.isArmed = true;
    if (this.timer) return;
    this.timer = setInterval(() => {
      void this.probeFleetWithMutex(hooks);
    }, intervalMs);
    log.info('FleetAutoHealWatchdog armed after bootAllFleetSimsOnStartup');
  }

  public async probeFleetWithMutex(hooks: WatchdogHooks): Promise<void> {
    if (!this.isArmed || this.isTicking) return;
    this.isTicking = true;
    try {
      await this.tick(hooks);
    } finally {
      this.isTicking = false;
    }
  }

  private async tick(hooks: WatchdogHooks): Promise<void> {
    const sims = await hooks.getSims();
    const nowMs = Date.now();

    for (const sim of sims) {
      if (sim.status === 'READY' || sim.status === 'CONNECTED') continue;

      if (sim.status === 'AUTH_EXPIRED' || sim.status === 'NEEDS_PAIRING') {
        await hooks.pauseSession(sim.phoneDigits, `Circuit breaker tripped: ${sim.status}`);
        continue;
      }

      const decision = shouldAutoHealSim({
        phoneDigits: sim.phoneDigits,
        status: sim.status,
        attemptCount: sim.attemptCount,
        lastAttemptAtMs: sim.lastAttemptAtMs,
        nowMs,
        isPaused: sim.isPaused,
        isLocked: hooks.isLocked(sim.phoneDigits),
      });

      if (!decision.shouldHeal) continue;

      const task = hooks.reconnectSim(sim.phoneDigits).catch(async (err) => {
        const msg = err instanceof Error ? err.message : String(err);
        const code = classifyBootErrorCode(msg);
        log.error(`Auto-heal failed for ${maskPhoneLast4(sim.phoneDigits)} [${code}]: ${msg}`);
        if (code === 'AUTH_EXPIRED') {
          await hooks.pauseSession(sim.phoneDigits, `Circuit breaker tripped: ${code}`);
        }
      });

      this.inFlightReconnects.add(task);
      void task.finally(() => this.inFlightReconnects.delete(task));
    }
  }

  public async stop(): Promise<void> {
    this.isArmed = false;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (this.inFlightReconnects.size > 0) {
      log.info(`Draining ${this.inFlightReconnects.size} in-flight reconnect(s)...`);
      await Promise.allSettled([...this.inFlightReconnects]);
    }
  }
}

export const fleetAutoHealWatchdogService = new FleetAutoHealWatchdogService();
