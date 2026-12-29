import os from 'node:os';
import { createLogger } from '../../../utils/logger.js';
import { computeDynamicStaggerDelayMs } from '../hygiene/fleetLockHygiene.fp.js';

const log = createLogger('FleetBootSemaphore');

export interface BootLaunchResult<T> {
  ok: boolean;
  value?: T;
  error?: string;
}

/**
 * Bounded concurrency semaphore for SIM browser launches with hard timeout
 * and dynamic CPU/RAM pressure stagger delay.
 */
export class FleetBootSemaphoreService {
  private activeCount = 0;
  private readonly maxConcurrent: number;
  private readonly baseStaggerMs: number;
  private readonly queue: Array<() => void> = [];

  constructor(maxConcurrent = 2, baseStaggerMs = 1500) {
    this.maxConcurrent = maxConcurrent;
    this.baseStaggerMs = baseStaggerMs;
  }

  private async acquire(): Promise<void> {
    if (this.activeCount < this.maxConcurrent) {
      this.activeCount++;
      return;
    }
    await new Promise<void>((resolve) => {
      this.queue.push(resolve);
    });
    this.activeCount++;
  }

  private release(): void {
    this.activeCount = Math.max(0, this.activeCount - 1);
    const next = this.queue.shift();
    if (next) next();
  }

  public getDynamicStaggerMs(): number {
    const totalMem = os.totalmem() || 1;
    const freeMemRatio = os.freemem() / totalMem;
    const cpuCount = os.cpus().length || 1;
    const load1m = os.loadavg()[0] ?? 0;
    const cpuLoadRatio = Math.min(1, load1m / cpuCount);
    return computeDynamicStaggerDelayMs(this.baseStaggerMs, freeMemRatio, cpuLoadRatio);
  }

  public async acquireAndLaunch<T>(
    phoneDigits: string,
    fn: () => Promise<T>,
    timeoutMs = 45_000
  ): Promise<BootLaunchResult<T>> {
    await this.acquire();
    try {
      const staggerMs = this.getDynamicStaggerMs();
      if (staggerMs > 0) {
        await new Promise((r) => setTimeout(r, staggerMs));
      }

      const value = await Promise.race<T>([
        fn(),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error(`BROWSER_TIMEOUT: ${phoneDigits} exceeded ${timeoutMs}ms`)), timeoutMs)
        ),
      ]);
      return { ok: true, value };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      log.error(`acquireAndLaunch failed for ${phoneDigits}: ${message}`);
      return { ok: false, error: message };
    } finally {
      this.release();
    }
  }
}

export const fleetBootSemaphoreService = new FleetBootSemaphoreService();
