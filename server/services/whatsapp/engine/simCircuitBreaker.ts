/**
 * 3-State Circuit Breaker for WhatsApp Fleet SIMs (Point 35 / AEG-042)
 * Trips to OPEN after 5 consecutive failures within 10 minutes,
 * transitions to HALF_OPEN after 15 minutes for a single probe,
 * and resets to CLOSED on successful ready/heartbeat.
 */

export type CircuitState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

export interface SimCircuitSnapshot {
  phoneDigits: string;
  state: CircuitState;
  failuresInWindow: number;
  openedAtMs: number | null;
  lastFailureAtMs: number | null;
}

export interface CircuitBreakerConfig {
  failureThreshold?: number;
  failureWindowMs?: number;
  cooldownMs?: number;
}

const DEFAULT_THRESHOLD = 5;
const DEFAULT_WINDOW_MS = 10 * 60_000;
const DEFAULT_COOLDOWN_MS = 15 * 60_000;

export class SimCircuitBreaker {
  private readonly threshold: number;
  private readonly windowMs: number;
  private readonly cooldownMs: number;
  private readonly circuits = new Map<string, { state: CircuitState; failures: number[]; openedAt: number | null }>();

  constructor(config: CircuitBreakerConfig = {}) {
    this.threshold = config.failureThreshold ?? DEFAULT_THRESHOLD;
    this.windowMs = config.failureWindowMs ?? DEFAULT_WINDOW_MS;
    this.cooldownMs = config.cooldownMs ?? DEFAULT_COOLDOWN_MS;
  }

  private getOrCreate(phoneDigits: string) {
    let entry = this.circuits.get(phoneDigits);
    if (!entry) {
      entry = { state: 'CLOSED', failures: [], openedAt: null };
      this.circuits.set(phoneDigits, entry);
    }
    return entry;
  }

  /** Returns true if the SIM is allowed to attempt a boot/reconnect. */
  canAttempt(phoneDigits: string, nowMs: number = Date.now()): boolean {
    const entry = this.getOrCreate(phoneDigits);
    if (entry.state === 'CLOSED') return true;
    if (entry.state === 'OPEN' && entry.openedAt !== null && nowMs - entry.openedAt >= this.cooldownMs) {
      entry.state = 'HALF_OPEN';
      return true;
    }
    return entry.state === 'HALF_OPEN';
  }

  /** Record a failure; trips to OPEN if threshold is reached within the window. */
  recordFailure(phoneDigits: string, nowMs: number = Date.now()): CircuitState {
    const entry = this.getOrCreate(phoneDigits);
    const cutoff = nowMs - this.windowMs;
    entry.failures = entry.failures.filter((ts) => ts >= cutoff);
    entry.failures.push(nowMs);

    if (entry.state === 'HALF_OPEN' || entry.failures.length >= this.threshold) {
      entry.state = 'OPEN';
      entry.openedAt = nowMs;
    }
    return entry.state;
  }

  /** Record a successful ready/heartbeat; resets circuit to CLOSED. */
  recordSuccess(phoneDigits: string): void {
    const entry = this.getOrCreate(phoneDigits);
    entry.state = 'CLOSED';
    entry.failures = [];
    entry.openedAt = null;
  }

  getSnapshot(phoneDigits: string, nowMs: number = Date.now()): SimCircuitSnapshot {
    const entry = this.getOrCreate(phoneDigits);
    const cutoff = nowMs - this.windowMs;
    const recent = entry.failures.filter((ts) => ts >= cutoff);
    return {
      phoneDigits,
      state: entry.state,
      failuresInWindow: recent.length,
      openedAtMs: entry.openedAt,
      lastFailureAtMs: recent.length > 0 ? recent[recent.length - 1] : null,
    };
  }
}

export const fleetCircuitBreaker = new SimCircuitBreaker();
