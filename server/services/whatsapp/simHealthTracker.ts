import fs from 'fs';
import path from 'path';

export interface SimHealthRecord {
  sent: number;
  delivered: number;
  rateLimitErrors: number;
  otherErrors: number;
  avgLatencyMs: number;
  consecutiveErrors: number;
  cooldownUntil: number;
  healthScore: number;
}

const BACKOFF_STEPS_MS = [5 * 60_000, 15 * 60_000, 60 * 60_000];
const DEFAULT_PERSIST_PATH = path.resolve(process.cwd(), 'data/campaign-workspace/sim-health-state.json');

export class SimHealthTracker {
  private readonly records = new Map<string, SimHealthRecord>();
  private readonly persistPath: string | null;

  constructor(persistPath: string | null = process.env.NODE_ENV === 'test' ? null : DEFAULT_PERSIST_PATH) {
    this.persistPath = persistPath;
    this.load();
  }

  private getOrCreate(phone: string): SimHealthRecord {
    let rec = this.records.get(phone);
    if (!rec) {
      rec = {
        sent: 0,
        delivered: 0,
        rateLimitErrors: 0,
        otherErrors: 0,
        avgLatencyMs: 0,
        consecutiveErrors: 0,
        cooldownUntil: 0,
        healthScore: 100,
      };
      this.records.set(phone, rec);
    }
    return rec;
  }

  private recomputeScore(rec: SimHealthRecord): void {
    const totalAttempts = rec.sent + rec.rateLimitErrors + rec.otherErrors;
    if (totalAttempts === 0) {
      rec.healthScore = 100;
      return;
    }
    const deliveryRate = rec.sent > 0 ? rec.delivered / rec.sent : 1;
    const errorPenalty = Math.min(60, rec.rateLimitErrors * 15 + rec.otherErrors * 5);
    const latencyPenalty = rec.avgLatencyMs > 5000 ? 10 : rec.avgLatencyMs > 2000 ? 5 : 0;
    rec.healthScore = Math.max(0, Math.round(deliveryRate * 100 - errorPenalty - latencyPenalty));
  }

  private load(): void {
    if (!this.persistPath) return;
    try {
      if (!fs.existsSync(this.persistPath)) return;
      const raw = JSON.parse(fs.readFileSync(this.persistPath, 'utf8')) as Record<string, SimHealthRecord>;
      for (const [phone, rec] of Object.entries(raw)) {
        if (rec && typeof rec.healthScore === 'number') this.records.set(phone, rec);
      }
    } catch {
      // Best-effort load
    }
  }

  private save(): void {
    if (!this.persistPath) return;
    try {
      fs.mkdirSync(path.dirname(this.persistPath), { recursive: true });
      const payload: Record<string, SimHealthRecord> = {};
      for (const [phone, rec] of this.records.entries()) payload[phone] = rec;
      fs.writeFileSync(this.persistPath, JSON.stringify(payload, null, 2), 'utf8');
    } catch {
      // Best-effort save
    }
  }

  recordSendSuccess(phone: string, latencyMs: number, delivered = true): SimHealthRecord {
    const rec = this.getOrCreate(phone);
    rec.sent += 1;
    if (delivered) rec.delivered += 1;
    rec.consecutiveErrors = 0;
    rec.cooldownUntil = 0;
    rec.avgLatencyMs = rec.sent === 1 ? latencyMs : Math.round(rec.avgLatencyMs * 0.8 + latencyMs * 0.2);
    this.recomputeScore(rec);
    this.save();
    return { ...rec };
  }

  recordError(phone: string, isRateOrForbidden: boolean, now: number = Date.now()): { record: SimHealthRecord; cooldownMs: number } {
    const rec = this.getOrCreate(phone);
    rec.consecutiveErrors += 1;
    if (isRateOrForbidden) rec.rateLimitErrors += 1;
    else rec.otherErrors += 1;

    const stepIndex = Math.min(rec.consecutiveErrors - 1, BACKOFF_STEPS_MS.length - 1);
    const cooldownMs = isRateOrForbidden ? BACKOFF_STEPS_MS[stepIndex] : 60_000;
    rec.cooldownUntil = now + cooldownMs;
    this.recomputeScore(rec);
    this.save();
    return { record: { ...rec }, cooldownMs };
  }

  getCooldownUntil(phone: string): number {
    return this.records.get(phone)?.cooldownUntil ?? 0;
  }

  resetCooldown(phone: string): void {
    const rec = this.getOrCreate(phone);
    rec.consecutiveErrors = 0;
    rec.cooldownUntil = 0;
    this.recomputeScore(rec);
    this.save();
  }

  getHealth(phone: string): SimHealthRecord {
    return { ...this.getOrCreate(phone) };
  }
}

export const simHealthTracker = new SimHealthTracker();
