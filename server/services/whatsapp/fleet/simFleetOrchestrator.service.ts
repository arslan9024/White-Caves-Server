import { normalizePhoneDigits } from '../lindaPoolAccountsConfig.js';
import {
  createInitialSimHealthRecord,
  recordSimAck,
  recordSimSendFailure,
  recordSimSendSuccess,
  rollDailyQuotaIfNeeded,
  scoreSimCandidate,
  summarizeFleetHealth,
} from './simHealthTelemetry.fp.js';
import type {
  SimCandidateScore,
  SimFleetHealthSummary,
  SimHealthRecord,
} from './simHealthTelemetry.types.js';

export class SimFleetOrchestratorService {
  private readonly records = new Map<string, SimHealthRecord>();

  public getOrCreateRecord(phoneOrDigits: string, nowMs = Date.now()): SimHealthRecord {
    const digits = normalizePhoneDigits(phoneOrDigits);
    const existing = this.records.get(digits);
    if (!existing) {
      const created = createInitialSimHealthRecord(digits, nowMs);
      this.records.set(digits, created);
      return created;
    }
    const rolled = rollDailyQuotaIfNeeded(existing, nowMs);
    if (rolled !== existing) {
      this.records.set(digits, rolled);
    }
    return rolled;
  }

  public markSent(phoneOrDigits: string, nowMs = Date.now()): SimHealthRecord {
    const updated = recordSimSendSuccess(this.getOrCreateRecord(phoneOrDigits, nowMs), nowMs);
    this.records.set(updated.digits, updated);
    return updated;
  }

  public markAck(phoneOrDigits: string, nowMs = Date.now()): SimHealthRecord {
    const updated = recordSimAck(this.getOrCreateRecord(phoneOrDigits, nowMs), nowMs);
    this.records.set(updated.digits, updated);
    return updated;
  }

  public markFailure(phoneOrDigits: string, reason: string, nowMs = Date.now()): SimHealthRecord {
    const updated = recordSimSendFailure(
      this.getOrCreateRecord(phoneOrDigits, nowMs),
      reason,
      nowMs
    );
    this.records.set(updated.digits, updated);
    return updated;
  }

  public scoreCandidate(params: {
    phoneOrDigits: string;
    isConnected: boolean;
    inCooldown: boolean;
    hourlyUsed: number;
    hourlyLimit: number;
    dailyLimit?: number;
    nowMs?: number;
  }): SimCandidateScore {
    const record = this.getOrCreateRecord(params.phoneOrDigits, params.nowMs);
    return scoreSimCandidate({
      record,
      isConnected: params.isConnected,
      inCooldown: params.inCooldown,
      hourlyUsed: params.hourlyUsed,
      hourlyLimit: params.hourlyLimit,
      dailyLimit: params.dailyLimit,
    });
  }

  public getSummary(nowMs = Date.now()): SimFleetHealthSummary {
    const all = Array.from(this.records.values()).map((r) => rollDailyQuotaIfNeeded(r, nowMs));
    return summarizeFleetHealth(all);
  }
}

export const simFleetOrchestrator = new SimFleetOrchestratorService();
