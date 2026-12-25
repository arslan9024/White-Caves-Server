import fs from 'node:fs';
import path from 'node:path';
import { createLogger } from '../../../utils/logger.js';

const log = createLogger('SimRateLimitStore');

export interface SimRateLimitRecord {
  simId: string;
  simErrorCooldownUntil: number;
  dailyPairingCount: number;
  pairingDateKey: string;
}

/**
 * Persists simErrorCooldownUntil and per-SIM dailyPairingCount across restarts
 * per TURING-HARDWARE-FAILFAST-020.
 */
export class SimRateLimitStoreService {
  private readonly storePath: string;

  constructor(storePath = path.resolve(process.cwd(), '.linda-vault', 'sim-rate-limits.json')) {
    this.storePath = storePath;
  }

  private readAll(): Record<string, SimRateLimitRecord> {
    if (!fs.existsSync(this.storePath)) return {};
    try {
      return JSON.parse(fs.readFileSync(this.storePath, 'utf-8')) as Record<string, SimRateLimitRecord>;
    } catch (err) {
      log.warn(`Failed to read rate-limit store: ${err instanceof Error ? err.message : String(err)}`);
      return {};
    }
  }

  private writeAll(data: Record<string, SimRateLimitRecord>): void {
    fs.mkdirSync(path.dirname(this.storePath), { recursive: true });
    const tmp = `${this.storePath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf-8');
    fs.renameSync(tmp, this.storePath);
  }

  public getRecord(simId: string): SimRateLimitRecord {
    const all = this.readAll();
    const today = new Date().toISOString().slice(0, 10);
    const existing = all[simId];
    if (!existing) {
      return { simId, simErrorCooldownUntil: 0, dailyPairingCount: 0, pairingDateKey: today };
    }
    if (existing.pairingDateKey !== today) {
      return { ...existing, dailyPairingCount: 0, pairingDateKey: today };
    }
    return existing;
  }

  public setCooldownUntil(simId: string, cooldownUntilMs: number): void {
    const all = this.readAll();
    const current = this.getRecord(simId);
    all[simId] = { ...current, simErrorCooldownUntil: cooldownUntilMs };
    this.writeAll(all);
  }

  public incrementDailyPairingCount(simId: string): number {
    const all = this.readAll();
    const current = this.getRecord(simId);
    const nextCount = current.dailyPairingCount + 1;
    all[simId] = { ...current, dailyPairingCount: nextCount };
    this.writeAll(all);
    return nextCount;
  }
}

export const simRateLimitStoreService = new SimRateLimitStoreService();
