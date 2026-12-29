import fs from 'node:fs';
import path from 'node:path';
import { createLogger } from '../../../utils/logger.js';
import { normalizePhoneDigits } from '../sessionIdCodec.fp.js';

const log = createLogger('SimRateLimitStore');

export interface SimRateLimitRecord {
  phoneDigits: string;
  simErrorCooldownUntil: number;
  dailyPairingCount: number;
  pairingDateKey: string;
}

/**
 * Persists simErrorCooldownUntil and per-SIM dailyPairingCount across restarts
 * keyed strictly by `phoneDigits` per TURING-HARDWARE-FAILFAST-020.
 */
export class SimRateLimitStoreService {
  private readonly storePath: string;

  constructor(storePath = path.resolve(process.cwd(), '.linda-vault', 'sim-rate-limits.json')) {
    this.storePath = storePath;
  }

  private resolveKey(phoneOrSession: string): string {
    return normalizePhoneDigits(phoneOrSession) ?? String(phoneOrSession ?? '').trim();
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

  public getRecord(phoneDigitsInput: string): SimRateLimitRecord {
    const key = this.resolveKey(phoneDigitsInput);
    const all = this.readAll();
    const today = new Date().toISOString().slice(0, 10);
    const existing = all[key];
    if (!existing) {
      return { phoneDigits: key, simErrorCooldownUntil: 0, dailyPairingCount: 0, pairingDateKey: today };
    }
    if (existing.pairingDateKey !== today) {
      return {
        phoneDigits: existing.phoneDigits ?? key,
        simErrorCooldownUntil: existing.simErrorCooldownUntil,
        dailyPairingCount: 0,
        pairingDateKey: today,
      };
    }
    return {
      phoneDigits: existing.phoneDigits ?? key,
      simErrorCooldownUntil: existing.simErrorCooldownUntil,
      dailyPairingCount: existing.dailyPairingCount,
      pairingDateKey: existing.pairingDateKey,
    };
  }

  public setCooldownUntil(phoneDigitsInput: string, cooldownUntilMs: number): void {
    const key = this.resolveKey(phoneDigitsInput);
    const all = this.readAll();
    const current = this.getRecord(key);
    all[key] = { ...current, phoneDigits: key, simErrorCooldownUntil: cooldownUntilMs };
    this.writeAll(all);
  }

  public incrementDailyPairingCount(phoneDigitsInput: string): number {
    const key = this.resolveKey(phoneDigitsInput);
    const all = this.readAll();
    const current = this.getRecord(key);
    const nextCount = current.dailyPairingCount + 1;
    all[key] = { ...current, phoneDigits: key, dailyPairingCount: nextCount };
    this.writeAll(all);
    return nextCount;
  }
}

export const simRateLimitStoreService = new SimRateLimitStoreService();
