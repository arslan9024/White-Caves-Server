/**
 * fleetProbation.service.ts — Stateful per-SIM probation & pacing coordinator.
 * Emits masked `whatsapp:probation:transition` Socket.io events on state changes.
 * AEG-042 (<350 lines) | AEG-043-P (masked payloads) | AEG-046 (OOP/FP)
 */

import fs from 'node:fs';
import path from 'node:path';
import { getSocketServer } from '../../socketServer.js';
import { logger } from '../../../utils/logger.js';
import { normalizePhoneDigits } from './fleetCanonicalIndex.fp.js';
import { maskPhoneLast4 } from './fleetTelemetryPayload.fp.js';
import {
  computeDynamicQuotaSpreadMs,
  evaluateProbationTransition,
  PROBATION_RECOVERY_CLEAN_SENDS,
  resolveDailyLimit,
  type PacingMode,
  type ProbationEvent,
  type SimProbationState,
} from './fleetPacingProbation.fp.js';

export interface MaskedProbationTransitionEvent {
  readonly phoneDigits: string;
  readonly maskedPhone: string;
  readonly fromMode: PacingMode;
  readonly toMode: PacingMode;
  readonly dailyLimit: 40 | 20 | 0;
  readonly consecutiveCleanSends: number;
  readonly recoveryThreshold: 15;
  readonly timestamp: string;
}

const DEFAULT_LEDGER_PATH = path.resolve(
  process.cwd(),
  'data',
  'whatsapp-fleet-probation-ledger.json',
);

interface PersistedProbationEntry {
  pacingMode: PacingMode;
  sentToday: number;
  dailyLimit: 40 | 20 | 0;
  consecutiveCleanSends: number;
  recoveryThreshold: 15;
  nextEligibleAtMs: number;
  ledgerDay: string;
}

class FleetProbationService {
  private readonly states = new Map<string, SimProbationState>();
  private ledgerPath: string = DEFAULT_LEDGER_PATH;
  private loaded = false;

  public setLedgerPath(customPath: string): void {
    this.ledgerPath = customPath;
    this.states.clear();
    this.loaded = false;
  }

  private ensureLoaded(): void {
    if (this.loaded) return;
    this.loaded = true;
    try {
      if (!fs.existsSync(this.ledgerPath)) return;
      const raw = JSON.parse(fs.readFileSync(this.ledgerPath, 'utf8')) as Record<
        string,
        PersistedProbationEntry
      >;
      const today = new Date().toISOString().slice(0, 10);
      for (const [key, entry] of Object.entries(raw)) {
        if (!entry || typeof entry !== 'object') continue;
        const sameDay = entry.ledgerDay === today;
        this.states.set(key, {
          pacingMode: entry.pacingMode ?? 'STANDARD',
          sentToday: sameDay ? (entry.sentToday ?? 0) : 0,
          dailyLimit: entry.dailyLimit ?? resolveDailyLimit(entry.pacingMode ?? 'STANDARD'),
          consecutiveCleanSends: entry.consecutiveCleanSends ?? 0,
          recoveryThreshold: PROBATION_RECOVERY_CLEAN_SENDS,
          nextEligibleAtMs: entry.nextEligibleAtMs ?? Date.now(),
        });
      }
    } catch {
      // Corrupt or unreadable ledger; start fresh
    }
  }

  private persistToDisk(): void {
    try {
      const dir = path.dirname(this.ledgerPath);
      fs.mkdirSync(dir, { recursive: true });
      const today = new Date().toISOString().slice(0, 10);
      const out: Record<string, PersistedProbationEntry> = {};
      for (const [key, st] of this.states.entries()) {
        out[key] = { ...st, ledgerDay: today };
      }
      const tmp = `${this.ledgerPath}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(out, null, 2), 'utf8');
      fs.renameSync(tmp, this.ledgerPath);
    } catch {
      // Non-fatal in read-only or test environments
    }
  }

  private normalizeKey(phoneOrIdentifier: string): string {
    return normalizePhoneDigits(phoneOrIdentifier) ?? (phoneOrIdentifier.replace(/\D/g, '') || phoneOrIdentifier);
  }

  public getSimState(phoneOrIdentifier: string, defaultMode: PacingMode = 'STANDARD'): SimProbationState {
    this.ensureLoaded();
    const key = this.normalizeKey(phoneOrIdentifier);
    const existing = this.states.get(key);
    if (existing) return existing;

    const initial: SimProbationState = {
      pacingMode: defaultMode,
      sentToday: 0,
      dailyLimit: resolveDailyLimit(defaultMode),
      consecutiveCleanSends: 0,
      recoveryThreshold: PROBATION_RECOVERY_CLEAN_SENDS,
      nextEligibleAtMs: Date.now(),
    };
    this.states.set(key, initial);
    return initial;
  }

  public recordEvent(phoneOrIdentifier: string, event: ProbationEvent): SimProbationState {
    const key = this.normalizeKey(phoneOrIdentifier);
    const current = this.getSimState(phoneOrIdentifier);
    const result = evaluateProbationTransition(current, event);
    let nextState = result.nextState;

    if (event.type === 'ACK_CONFIRMED' && (event.ack ?? 0) >= 1) {
      const sentToday = current.sentToday + 1;
      const pacing = computeDynamicQuotaSpreadMs({
        sentToday,
        dailyLimit: nextState.dailyLimit,
        pacingMode: nextState.pacingMode,
        nowMs: event.nowMs,
      });
      nextState = {
        ...nextState,
        sentToday,
        nextEligibleAtMs: pacing.nextEligibleAtMs,
      };
    }

    this.states.set(key, nextState);
    this.persistToDisk();

    if (result.transitioned) {
      const maskedPhone = maskPhoneLast4(key);
      const payload: MaskedProbationTransitionEvent = {
        phoneDigits: key,
        maskedPhone,
        fromMode: result.fromMode,
        toMode: result.toMode,
        dailyLimit: nextState.dailyLimit,
        consecutiveCleanSends: nextState.consecutiveCleanSends,
        recoveryThreshold: PROBATION_RECOVERY_CLEAN_SENDS,
        timestamp: new Date().toISOString(),
      };
      logger.info(
        `[FleetProbation] ${maskedPhone} transitioned ${result.fromMode} -> ${result.toMode} (dailyLimit=${nextState.dailyLimit})`,
      );
      try {
        const sock = getSocketServer() as unknown as {
          emit?: (ev: string, data: unknown) => void;
        } | null;
        sock?.emit?.('whatsapp:probation:transition', payload);
      } catch {
        // Socket server may not be initialized in unit tests
      }
    }

    return nextState;
  }

  public resetForTests(clearDisk = false): void {
    this.states.clear();
    this.loaded = false;
    if (clearDisk && fs.existsSync(this.ledgerPath)) {
      fs.rmSync(this.ledgerPath, { force: true });
    }
  }
}

export const fleetProbationService = new FleetProbationService();
