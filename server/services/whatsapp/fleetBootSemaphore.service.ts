/**
 * fleetBootSemaphore.service.ts — Single-concurrency (maxConcurrent = 1) Chromium
 * launch mutex with 60s timeout, AUTH_EXPIRED circuit breaker, pinned local
 * webVersionCache, background-throttling-disabled flags, and SIGINT/SIGTERM drain.
 * AEG-042 (<350 lines) | AEG-046 (Stateful *.service.ts)
 */

import path from 'node:path';
import {
  computeJitteredBootCooldownMs,
  sortBootCandidatesMasterFirst,
  type BootCandidate,
} from './fleetBootPolicy.fp.js';
import { activeClientRegistry } from './activeClientRegistry.service.js';
import { resolveCanonicalIdentity } from './sessionIdentityCodec.fp.js';
import { windowsChromeReaper } from './windowsChromeReaper.service.js';

export const BOOT_LAUNCH_TIMEOUT_MS = 60_000;
export const PINNED_WEB_VERSION_CACHE_PATH = path.resolve(process.cwd(), '.wwebjs_cache');

export const FLEET_CHROMIUM_ARGS = [
  '--no-sandbox',
  '--disable-setuid-sandbox',
  '--disable-dev-shm-usage',
  '--disable-background-timer-throttling',
  '--disable-backgrounding-occluded-windows',
  '--disable-renderer-backgrounding',
  '--disable-gpu',
] as const;

export interface DrainableBrowserClient {
  destroy(): Promise<void>;
}

export interface BootLaunchResult<T = unknown> {
  readonly phoneDigits: string;
  readonly ok: boolean;
  readonly value?: T;
  readonly error?: string;
  readonly circuitBroken?: boolean;
}

export class FleetBootSemaphoreService {
  private readonly maxConcurrent = 1;
  private activeCount = 0;
  private readonly authExpiredPhones = new Set<string>();
  private readonly activeClients = new Map<string, DrainableBrowserClient>();
  private readonly waiters: Array<() => void> = [];
  private drainRegistered = false;
  private isDraining = false;

  public getPinnedWebVersionCacheConfig() {
    return {
      type: 'local' as const,
      path: PINNED_WEB_VERSION_CACHE_PATH,
    };
  }

  public getChromiumLaunchArgs(): readonly string[] {
    return FLEET_CHROMIUM_ARGS;
  }

  public markAuthExpired(phoneDigits: string): void {
    this.authExpiredPhones.add(phoneDigits);
  }

  public clearAuthExpired(phoneDigits: string): void {
    this.authExpiredPhones.delete(phoneDigits);
  }

  public isCircuitBroken(phoneDigits: string): boolean {
    return this.authExpiredPhones.has(phoneDigits);
  }

  public registerClient(phoneDigits: string, client: DrainableBrowserClient): void {
    this.activeClients.set(phoneDigits, client);
  }

  public unregisterClient(phoneDigits: string): void {
    this.activeClients.delete(phoneDigits);
  }

  public async acquireAndLaunch<T>(
    phoneDigits: string,
    launcher: () => Promise<T>,
    timeoutMs = BOOT_LAUNCH_TIMEOUT_MS,
  ): Promise<BootLaunchResult<T>> {
    if (this.isDraining) {
      return { phoneDigits, ok: false, error: 'FLEET_DRAINING' };
    }
    if (this.authExpiredPhones.has(phoneDigits)) {
      return { phoneDigits, ok: false, error: 'AUTH_EXPIRED', circuitBroken: true };
    }

    const { canonicalSimKey, canonicalFolderName } = resolveCanonicalIdentity(phoneDigits);
    return activeClientRegistry.coalesceBoot(canonicalSimKey, async () => {
      if (this.activeCount >= this.maxConcurrent) {
        await new Promise<void>((resolve) => {
          this.waiters.push(resolve);
        });
      }
      if (this.isDraining) {
        return { phoneDigits: canonicalSimKey, ok: false, error: 'FLEET_DRAINING' };
      }

      this.activeCount += 1;
      let timer: NodeJS.Timeout | undefined;
      try {
        await windowsChromeReaper.reapAndUnlock(canonicalFolderName);
        const value = await Promise.race([
          launcher(),
          new Promise<never>((_, reject) => {
            timer = setTimeout(() => reject(new Error(`BOOT_TIMEOUT_${timeoutMs}ms`)), timeoutMs);
          }),
        ]);
        return { phoneDigits: canonicalSimKey, ok: true, value };
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        if (message.includes('AUTH_EXPIRED')) {
          this.authExpiredPhones.add(canonicalSimKey);
        }
        if (/BOOT_TIMEOUT_|browser is already running|BROWSER_LOCK_CONTENTION/i.test(message)) {
          await windowsChromeReaper.reapAndUnlock(canonicalFolderName);
          if (message.startsWith('BOOT_TIMEOUT_')) {
            return { phoneDigits: canonicalSimKey, ok: false, error: message };
          }
          return { phoneDigits: canonicalSimKey, ok: false, error: 'BROWSER_LOCK_CONTENTION' };
        }
        return { phoneDigits: canonicalSimKey, ok: false, error: message };
      } finally {
        if (timer) clearTimeout(timer);
        this.activeCount = Math.max(0, this.activeCount - 1);
        const nextWaiter = this.waiters.shift();
        if (nextWaiter) nextWaiter();
      }
    });
  }

  public async bootSerialQueue<T extends BootCandidate, R>(
    candidates: readonly T[],
    launcher: (candidate: T) => Promise<R>,
    cooldownMsFn: () => number = computeJitteredBootCooldownMs,
  ): Promise<BootLaunchResult<R>[]> {
    const ordered = sortBootCandidatesMasterFirst(candidates);
    const results: BootLaunchResult<R>[] = [];

    for (let i = 0; i < ordered.length; i++) {
      if (this.isDraining) break;
      const candidate = ordered[i];
      const res = await this.acquireAndLaunch(candidate.phoneDigits, () => launcher(candidate));
      results.push(res);

      if (i < ordered.length - 1 && !this.isDraining) {
        const waitMs = cooldownMsFn();
        if (waitMs > 0) await new Promise((r) => setTimeout(r, waitMs));
      }
    }
    return results;
  }

  public async drainAllBrowsers(): Promise<number> {
    this.isDraining = true;
    while (this.waiters.length > 0) {
      const waiter = this.waiters.shift();
      if (waiter) waiter();
    }
    let closed = 0;
    for (const [phoneDigits, client] of this.activeClients.entries()) {
      try {
        await client.destroy();
        closed += 1;
      } catch {
        // Best-effort drain on shutdown
      } finally {
        this.activeClients.delete(phoneDigits);
      }
    }
    return closed;
  }

  public registerShutdownHooks(): void {
    if (this.drainRegistered) return;
    this.drainRegistered = true;
    const handler = () => {
      void this.drainAllBrowsers();
    };
    process.once('SIGINT', handler);
    process.once('SIGTERM', handler);
  }
}

export const fleetBootSemaphore = new FleetBootSemaphoreService();
