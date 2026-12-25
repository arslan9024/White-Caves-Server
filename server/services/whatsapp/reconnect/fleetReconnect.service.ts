import { createLogger } from '../../../utils/logger.js';
import { classifyBootErrorCode, type BootErrorCode } from '../watchdog/watchdogPolicy.fp.js';

const log = createLogger('FleetReconnect');

export interface ReconcileResult {
  ok: boolean;
  simId: string;
  skippedReason?: string;
  errorCode?: BootErrorCode;
}

/**
 * Reconnect orchestrator guarding reconcileState against activeLocks
 * and recovering secondary SIMs that failed initial boot.
 */
export class FleetReconnectService {
  private readonly activeLocks = new Set<string>();

  public hasActiveLock(simId: string): boolean {
    return this.activeLocks.has(simId);
  }

  public async reconcileState(
    simId: string,
    wasBootFailure: boolean,
    reconnectFn: () => Promise<void>
  ): Promise<ReconcileResult> {
    if (this.activeLocks.has(simId)) {
      return { ok: false, simId, skippedReason: 'ACTIVE_LOCK' };
    }

    this.activeLocks.add(simId);
    try {
      if (wasBootFailure) {
        log.info(`Recovering secondary SIM ${simId} after initial boot failure`);
      }
      await reconnectFn();
      return { ok: true, simId };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const errorCode = classifyBootErrorCode(msg);
      log.error(`reconcileState failed for ${simId} [${errorCode}]: ${msg}`);
      return { ok: false, simId, errorCode };
    } finally {
      this.activeLocks.delete(simId);
    }
  }
}

export const fleetReconnectService = new FleetReconnectService();
