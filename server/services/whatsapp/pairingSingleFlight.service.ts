// server/services/whatsapp/pairingSingleFlight.service.ts (< 350 lines | AEG-042, AEG-046)
import { PAIRING_STAGE_HISTORY_LIMIT } from './pairingHandshake.constants.js';
import type { PairingStageEvent } from './pairingHandshakeCodec.fp.js';

/**
 * In-memory per-phoneDigits single-flight mutex and bounded stage-history ring buffer
 * (last 10 transitions) to prevent duplicate Chromium launches on concurrent POST /pair.
 */
export class PairingSingleFlightService {
  private readonly activeJobs = new Map<string, Promise<void>>();
  private readonly stageHistory = new Map<string, PairingStageEvent[]>();

  public isActive(phoneDigits: string): boolean {
    return this.activeJobs.has(phoneDigits);
  }

  public getActiveJob(phoneDigits: string): Promise<void> | undefined {
    return this.activeJobs.get(phoneDigits);
  }

  public clearJob(phoneDigits: string): boolean {
    return this.activeJobs.delete(phoneDigits);
  }

  public registerJob(phoneDigits: string, job: Promise<void>): boolean {
    if (this.activeJobs.has(phoneDigits)) {
      return false;
    }
    const tracked = job.finally(() => {
      if (this.activeJobs.get(phoneDigits) === tracked) {
        this.activeJobs.delete(phoneDigits);
      }
    });
    this.activeJobs.set(phoneDigits, tracked);
    return true;
  }

  public recordStage(phoneDigits: string, event: PairingStageEvent): void {
    const history = this.stageHistory.get(phoneDigits) ?? [];
    history.push(event);
    if (history.length > PAIRING_STAGE_HISTORY_LIMIT) {
      history.shift();
    }
    this.stageHistory.set(phoneDigits, history);
  }

  public getStageHistory(phoneDigits: string): readonly PairingStageEvent[] {
    return this.stageHistory.get(phoneDigits) ?? [];
  }

  public getLatestStage(phoneDigits: string): PairingStageEvent | null {
    const history = this.stageHistory.get(phoneDigits);
    if (!history || history.length === 0) return null;
    return history[history.length - 1] ?? null;
  }
}

export const pairingSingleFlightService = new PairingSingleFlightService();
