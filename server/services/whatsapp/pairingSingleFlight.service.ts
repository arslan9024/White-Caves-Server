// server/services/whatsapp/pairingSingleFlight.service.ts (< 350 lines | AEG-042, AEG-046)
import { PAIRING_STAGE_HISTORY_LIMIT } from './pairingHandshake.constants.js';
import type { PairingStageEvent } from './pairingHandshakeCodec.fp.js';

/**
 * In-memory per-simId single-flight mutex and bounded stage-history ring buffer
 * (last 10 transitions) to prevent duplicate Chromium launches on concurrent POST /pair.
 */
export class PairingSingleFlightService {
  private readonly activeJobs = new Map<string, Promise<void>>();
  private readonly stageHistory = new Map<string, PairingStageEvent[]>();

  public isActive(simId: string): boolean {
    return this.activeJobs.has(simId);
  }

  public getActiveJob(simId: string): Promise<void> | undefined {
    return this.activeJobs.get(simId);
  }

  public clearJob(simId: string): boolean {
    return this.activeJobs.delete(simId);
  }

  public registerJob(simId: string, job: Promise<void>): boolean {
    if (this.activeJobs.has(simId)) {
      return false;
    }
    const tracked = job.finally(() => {
      if (this.activeJobs.get(simId) === tracked) {
        this.activeJobs.delete(simId);
      }
    });
    this.activeJobs.set(simId, tracked);
    return true;
  }

  public recordStage(simId: string, event: PairingStageEvent): void {
    const history = this.stageHistory.get(simId) ?? [];
    history.push(event);
    if (history.length > PAIRING_STAGE_HISTORY_LIMIT) {
      history.shift();
    }
    this.stageHistory.set(simId, history);
  }

  public getStageHistory(simId: string): readonly PairingStageEvent[] {
    return this.stageHistory.get(simId) ?? [];
  }

  public getLatestStage(simId: string): PairingStageEvent | null {
    const history = this.stageHistory.get(simId);
    if (!history || history.length === 0) return null;
    return history[history.length - 1] ?? null;
  }
}

export const pairingSingleFlightService = new PairingSingleFlightService();
