/**
 * tokenGovernor.service.ts — OOP service (AEG-046)
 *
 * AI Token & API Cost Circuit Breaker.
 * Enforces daily and per-thread LLM token ceilings in White-Caves-Server.
 * Triggers automated alerts on abnormal traffic spikes.
 */

import crypto from 'node:crypto';

export type ThreadUsage = {
  threadId: string;
  agentId: string;
  tokensUsed: number;
  requestCount: number;
  lastActivityAt: string;
};

export type DailyBudget = {
  date: string;
  totalTokensUsed: number;
  dailyTokenCeiling: number;
  percentUsed: number;
  isBreached: boolean;
  alerts: string[];
};

export type TokenCheckResult = {
  allowed: boolean;
  reason?: string;
  tokensRemaining: number;
};

const DEFAULT_DAILY_CEILING = 2_000_000;
const DEFAULT_THREAD_CEILING = 50_000;
const SPIKE_THRESHOLD_PCT = 80;

export class TokenGovernorService {
  private threadUsage: Map<string, ThreadUsage> = new Map();
  private dailyUsage: Map<string, number> = new Map();
  private readonly dailyCeiling: number;
  private readonly threadCeiling: number;
  private alerts: string[] = [];

  constructor(
    dailyCeiling = DEFAULT_DAILY_CEILING,
    threadCeiling = DEFAULT_THREAD_CEILING,
  ) {
    this.dailyCeiling = dailyCeiling;
    this.threadCeiling = threadCeiling;
  }

  private todayKey(): string {
    return new Date().toISOString().slice(0, 10);
  }

  private getTodayUsage(): number {
    return this.dailyUsage.get(this.todayKey()) ?? 0;
  }

  public canDispatchToSlot(slotStatus: 'ACTIVE' | 'VACANT'): TokenCheckResult {
    if (slotStatus === 'VACANT') {
      return {
        allowed: false,
        reason: 'VACANT_SLOT_BLOCKED',
        tokensRemaining: 0,
      };
    }
    const remaining = Math.max(0, this.dailyCeiling - this.getTodayUsage());
    return {
      allowed: remaining > 0,
      reason: remaining > 0 ? undefined : 'DAILY_CEILING_REACHED',
      tokensRemaining: remaining,
    };
  }

  /**
   * Check if a token request is allowed and record usage if so.
   */
  checkAndConsume(
    agentId: string,
    threadId: string,
    requestedTokens: number,
  ): TokenCheckResult {
    const todayUsage = this.getTodayUsage();
    const remaining = this.dailyCeiling - todayUsage;

    if (remaining <= 0) {
      this.addAlert(
        `Daily token ceiling (${this.dailyCeiling}) reached for ${this.todayKey()}`,
      );
      return {
        allowed: false,
        reason: 'Daily token ceiling reached',
        tokensRemaining: 0,
      };
    }

    const thread = this.threadUsage.get(threadId) ?? {
      threadId,
      agentId,
      tokensUsed: 0,
      requestCount: 0,
      lastActivityAt: new Date().toISOString(),
    };

    if (thread.tokensUsed + requestedTokens > this.threadCeiling) {
      this.addAlert(
        `Thread ${threadId} (agent: ${agentId}) exceeded per-thread ceiling of ${this.threadCeiling}`,
      );
      return {
        allowed: false,
        reason: `Per-thread token ceiling (${this.threadCeiling}) reached`,
        tokensRemaining: remaining,
      };
    }

    // Consume tokens
    thread.tokensUsed += requestedTokens;
    thread.requestCount += 1;
    thread.lastActivityAt = new Date().toISOString();
    this.threadUsage.set(threadId, thread);
    this.dailyUsage.set(this.todayKey(), todayUsage + requestedTokens);

    // Spike alert at threshold
    const pctUsed = ((todayUsage + requestedTokens) / this.dailyCeiling) * 100;
    if (pctUsed >= SPIKE_THRESHOLD_PCT) {
      const alertMsg = `Token spike alert: ${pctUsed.toFixed(1)}% of daily ceiling consumed`;
      if (!this.alerts.includes(alertMsg)) {
        this.addAlert(alertMsg);
      }
    }

    return {
      allowed: true,
      tokensRemaining: this.dailyCeiling - (todayUsage + requestedTokens),
    };
  }

  private addAlert(msg: string): void {
    const entry = `[${new Date().toISOString()}] ${msg}`;
    this.alerts.push(entry);
    console.warn(`[TokenGovernor] ${entry}`);
  }

  /** Get today's budget snapshot */
  getDailyBudget(): DailyBudget {
    const used = this.getTodayUsage();
    return {
      date: this.todayKey(),
      totalTokensUsed: used,
      dailyTokenCeiling: this.dailyCeiling,
      percentUsed: parseFloat(((used / this.dailyCeiling) * 100).toFixed(2)),
      isBreached: used >= this.dailyCeiling,
      alerts: [...this.alerts],
    };
  }

  /** Get usage for a specific thread */
  getThreadUsage(threadId: string): ThreadUsage | undefined {
    return this.threadUsage.get(threadId);
  }

  /** Reset daily usage (for use in cron/midnight reset) */
  resetDailyUsage(): void {
    this.dailyUsage.clear();
    this.alerts = [];
  }
}

export const tokenGovernorService = new TokenGovernorService();
