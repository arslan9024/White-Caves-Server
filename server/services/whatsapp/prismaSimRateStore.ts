/**
 * Prisma-Backed SimRateStateStore (AEG-042, AEG-046, AEG-043-P)
 *
 * Persists per-SIM anti-ban pacing state across server restarts and watchdog cycles.
 */

import { prisma } from '../../database.js';
import { maskPhoneNumber, type SimAccountTier, type SimPacingState } from './antiBanPacing.fp.js';
import type { SimRateStateStore } from './simRateGovernor.service.js';

interface SimRateLimitRecord {
  phoneDigits: string;
  phoneNumber: string | null;
  tier: string;
  probationDay: number;
  nextAvailableAt: Date | null;
  sentThisHour: number;
  hourWindowStart: Date | null;
  sentToday: number;
  dayWindowStart: Date | null;
  batchStreakCount: number;
  consecutiveAckFailures: number;
  isPaused: boolean;
  pausedUntil: Date | null;
  pauseReason: string | null;
  lastErrorReason: string | null;
}

interface SimRateLimitDelegate {
  findUnique(args: { where: { phoneDigits: string } }): Promise<SimRateLimitRecord | null>;
  upsert(args: {
    where: { phoneDigits: string };
    create: Record<string, unknown>;
    update: Record<string, unknown>;
  }): Promise<SimRateLimitRecord>;
}

function getDelegate(): SimRateLimitDelegate | null {
  const client = prisma as unknown as { simRateLimitState?: SimRateLimitDelegate };
  return client?.simRateLimitState ?? null;
}

export class PrismaSimRateStore implements SimRateStateStore {
  private readonly fallback = new Map<string, SimPacingState>();

  async load(phoneDigits: string): Promise<SimPacingState | null> {
    const delegate = getDelegate();
    if (!delegate) {
      return this.fallback.get(phoneDigits) ?? null;
    }

    try {
      const row = await delegate.findUnique({ where: { phoneDigits } });
      if (!row) return this.fallback.get(phoneDigits) ?? null;

      return {
        phoneDigits: row.phoneDigits,
        phoneNumber: row.phoneNumber ?? undefined,
        tier: row.tier as SimAccountTier,
        probationDay: row.probationDay,
        nextAvailableAt: row.nextAvailableAt,
        sentThisHour: row.sentThisHour,
        sentToday: row.sentToday,
        batchStreakCount: row.batchStreakCount,
        consecutiveAckFailures: row.consecutiveAckFailures,
        isPaused: row.isPaused,
        pauseReason: row.pauseReason,
      };
    } catch {
      return this.fallback.get(phoneDigits) ?? null;
    }
  }

  async save(state: SimPacingState): Promise<void> {
    this.fallback.set(state.phoneDigits, state);
    const delegate = getDelegate();
    if (!delegate) return;

    const now = new Date();
    const data = {
      phoneNumber: state.phoneNumber ? maskPhoneNumber(state.phoneNumber) : null,
      tier: state.tier,
      probationDay: state.probationDay,
      nextAvailableAt: state.nextAvailableAt,
      sentThisHour: state.sentThisHour,
      hourWindowStart: now,
      sentToday: state.sentToday,
      dayWindowStart: now,
      batchStreakCount: state.batchStreakCount,
      consecutiveAckFailures: state.consecutiveAckFailures,
      isPaused: state.isPaused,
      pausedUntil: state.isPaused ? new Date(now.getTime() + 45 * 60_000) : null,
      pauseReason: state.pauseReason,
      lastErrorReason: state.pauseReason,
    };

    try {
      await delegate.upsert({
        where: { phoneDigits: state.phoneDigits },
        create: { phoneDigits: state.phoneDigits, ...data },
        update: data,
      });
    } catch {
      // Fallback map already holds latest state if DB is temporarily unreachable
    }
  }
}
