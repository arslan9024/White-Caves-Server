/**
 * MultiSimAccountRotator.ts
 *
 * Single responsibility: Rotate outbound messaging across registered SIM numbers when hourly limits approach.
 * Category: 2️⃣ Domain / Feature (src/accounts/)
 * Law: Single Purpose File Law (< 350 lines).
 */

import fs from 'fs';
import path from 'path';

export interface MultiSimAccountRotatorOptions {
  maxHourlySends?: number;
  maxDailySends?: number;
  persistPath?: string | null;
}

const DEFAULT_PERSIST_PATH = path.resolve(process.cwd(), 'data/campaign-workspace/sim-rotator-state.json');

export class MultiSimAccountRotator {
  private readonly maxHourlySends: number;
  private readonly maxDailySends: number;
  private readonly persistPath: string | null;
  private readonly history: Map<string, number[]>;

  constructor({
    maxHourlySends = 20,
    maxDailySends = 120,
    persistPath = process.env.NODE_ENV === 'test' ? null : DEFAULT_PERSIST_PATH,
  }: MultiSimAccountRotatorOptions = {}) {
    this.maxHourlySends = maxHourlySends;
    this.maxDailySends = maxDailySends;
    this.persistPath = persistPath;
    this.history = new Map();
    this.loadFromDisk();
  }

  private loadFromDisk(): void {
    if (!this.persistPath) return;
    try {
      if (!fs.existsSync(this.persistPath)) return;
      const raw = JSON.parse(fs.readFileSync(this.persistPath, 'utf8')) as Record<string, number[]>;
      const oneDayAgo = Date.now() - 86_400_000;
      for (const [phone, timestamps] of Object.entries(raw)) {
        if (Array.isArray(timestamps)) {
          const active = timestamps.filter((t: any) => typeof t === 'number' && t > oneDayAgo);
          if (active.length > 0) this.history.set(phone, active);
        }
      }
    } catch {
      // Best-effort restore
    }
  }

  private saveToDisk(): void {
    if (!this.persistPath) return;
    try {
      fs.mkdirSync(path.dirname(this.persistPath), { recursive: true });
      const payload: Record<string, number[]> = {};
      const oneDayAgo = Date.now() - 86_400_000;
      for (const [phone, timestamps] of this.history.entries()) {
        const active = timestamps.filter((t: any) => t > oneDayAgo);
        if (active.length > 0) payload[phone] = active;
      }
      fs.writeFileSync(this.persistPath, JSON.stringify(payload, null, 2), 'utf8');
    } catch {
      // Best-effort persist
    }
  }

  recordSend(phone: string, now: number = Date.now()): void {
    const oneDayAgo = now - 86_400_000;
    const timestamps = (this.history.get(phone) ?? []).filter((t: any) => t > oneDayAgo);
    timestamps.push(now);
    this.history.set(phone, timestamps);
    this.saveToDisk();
  }

  getHourlyCount(phone: string, now: number = Date.now()): number {
    const timestamps = this.history.get(phone) ?? [];
    const oneHourAgo = now - 3_600_000;
    return timestamps.filter((t: any) => t > oneHourAgo).length;
  }

  getDailyCount(phone: string, now: number = Date.now()): number {
    const timestamps = this.history.get(phone) ?? [];
    const oneDayAgo = now - 86_400_000;
    const active = timestamps.filter((t: any) => t > oneDayAgo);
    this.history.set(phone, active);
    return active.length;
  }

  resetPhone(phone: string): void {
    this.history.delete(phone);
    this.saveToDisk();
  }

  selectBestAccount(availablePhones: string[] = [], now: number = Date.now()): string | null {
    if (!availablePhones.length) return null;

    let bestPhone: string | null = null;
    let lowestCount = Infinity;

    for (const phone of availablePhones) {
      const hourly = this.getHourlyCount(phone, now);
      const daily = this.getDailyCount(phone, now);
      if (hourly < this.maxHourlySends && daily < this.maxDailySends && hourly < lowestCount) {
        lowestCount = hourly;
        bestPhone = phone;
      }
    }
    return bestPhone;
  }
}

export default new MultiSimAccountRotator();

