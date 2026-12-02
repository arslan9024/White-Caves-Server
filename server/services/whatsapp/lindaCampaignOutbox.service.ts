/**
 * lindaCampaignOutbox.service.ts — OOP Service (AEG-046)
 *
 * Idempotent Outbox state machine for Linda WhatsApp campaigns (DH2 Part 1 & Part 6).
 * Prevents duplicate sends across `npm run dev` restarts and tracks per-recipient states:
 * QUEUED -> SENDING -> SENT / DELIVERED / REPLIED / RETRYABLE_FAIL / PERMANENT_FAIL / OPTED_OUT
 */
import fs from 'node:fs';
import path from 'node:path';

export type OutboxState =
  | 'QUEUED'
  | 'SENDING'
  | 'SENT'
  | 'DELIVERED'
  | 'REPLIED'
  | 'RETRYABLE_FAIL'
  | 'PERMANENT_FAIL'
  | 'OPTED_OUT';

export interface OutboxRecord {
  key: string;
  campaignId: string;
  phone: string;
  state: OutboxState;
  attempts: number;
  lastError?: string;
  updatedAt: string;
}

const TERMINAL_NO_RESEND_STATES = new Set<OutboxState>([
  'SENDING',
  'SENT',
  'DELIVERED',
  'REPLIED',
  'PERMANENT_FAIL',
  'OPTED_OUT',
]);

export class LindaCampaignOutboxService {
  private readonly records = new Map<string, OutboxRecord>();
  private persistPath: string | null = null;

  constructor(persistPath?: string) {
    if (persistPath) {
      this.persistPath = persistPath;
      this.loadFromDisk();
    }
  }

  private buildKey(campaignId: string, phone: string): string {
    return `${campaignId}::${phone}`;
  }

  private loadFromDisk(): void {
    if (!this.persistPath || !fs.existsSync(this.persistPath)) return;
    try {
      const raw = fs.readFileSync(this.persistPath, 'utf8');
      const parsed = JSON.parse(raw) as OutboxRecord[];
      if (Array.isArray(parsed)) {
        for (const rec of parsed) {
          if (rec?.key) this.records.set(rec.key, rec);
        }
      }
    } catch {
      // Ignore corrupt/empty outbox cache on startup
    }
  }

  private flushToDisk(): void {
    if (!this.persistPath) return;
    try {
      fs.mkdirSync(path.dirname(this.persistPath), { recursive: true });
      fs.writeFileSync(this.persistPath, JSON.stringify(Array.from(this.records.values()), null, 2), 'utf8');
    } catch {
      // Non-fatal persistence error
    }
  }

  enqueue(campaignId: string, phone: string): OutboxRecord {
    const key = this.buildKey(campaignId, phone);
    const existing = this.records.get(key);
    if (existing) return existing;

    const record: OutboxRecord = {
      key,
      campaignId,
      phone,
      state: 'QUEUED',
      attempts: 0,
      updatedAt: new Date().toISOString(),
    };
    this.records.set(key, record);
    this.flushToDisk();
    return record;
  }

  canDispatch(campaignId: string, phone: string): boolean {
    const rec = this.records.get(this.buildKey(campaignId, phone));
    if (!rec) return true;
    return !TERMINAL_NO_RESEND_STATES.has(rec.state);
  }

  transition(campaignId: string, phone: string, nextState: OutboxState, lastError?: string): OutboxRecord {
    const key = this.buildKey(campaignId, phone);
    const current = this.enqueue(campaignId, phone);
    const updated: OutboxRecord = {
      ...current,
      state: nextState,
      attempts: nextState === 'SENDING' ? current.attempts + 1 : current.attempts,
      lastError: lastError ?? current.lastError,
      updatedAt: new Date().toISOString(),
    };
    this.records.set(key, updated);
    this.flushToDisk();
    return updated;
  }

  getRecord(campaignId: string, phone: string): OutboxRecord | undefined {
    return this.records.get(this.buildKey(campaignId, phone));
  }

  retryFailed(campaignId?: string): number {
    let resetCount = 0;
    for (const [key, rec] of this.records.entries()) {
      if (campaignId && rec.campaignId !== campaignId) continue;
      if (rec.state === 'RETRYABLE_FAIL') {
        this.records.set(key, {
          ...rec,
          state: 'QUEUED',
          updatedAt: new Date().toISOString(),
        });
        resetCount++;
      }
    }
    if (resetCount > 0) this.flushToDisk();
    return resetCount;
  }

  clear(): void {
    this.records.clear();
    this.flushToDisk();
  }
}

export const lindaCampaignOutbox = new LindaCampaignOutboxService();
