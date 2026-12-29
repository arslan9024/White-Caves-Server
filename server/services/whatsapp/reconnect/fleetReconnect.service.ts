import { createLogger } from '../../../utils/logger.js';
import { classifyBootErrorCode, type BootErrorCode } from '../watchdog/watchdogPolicy.fp.js';

const log = createLogger('FleetReconnect');

export interface ReconcileResult {
  ok: boolean;
  phoneDigits: string;
  skippedReason?: string;
  errorCode?: BootErrorCode;
}

/**
 * Reconnect orchestrator guarding reconcileState against activeLocks
 * and recovering secondary lines that failed initial boot.
 */
export class FleetReconnectService {
  private readonly activeLocks = new Set<string>();

  public hasActiveLock(phoneDigits: string): boolean {
    return this.activeLocks.has(phoneDigits);
  }

  public async reconcileState(
    phoneDigits: string,
    wasBootFailure: boolean,
    reconnectFn: () => Promise<void>
  ): Promise<ReconcileResult> {
    if (this.activeLocks.has(phoneDigits)) {
      return { ok: false, phoneDigits, skippedReason: 'ACTIVE_LOCK' };
    }

    this.activeLocks.add(phoneDigits);
    try {
      if (wasBootFailure) {
        log.info(`Recovering secondary line ${phoneDigits} after initial boot failure`);
      }
      await reconnectFn();
      return { ok: true, phoneDigits };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const errorCode = classifyBootErrorCode(msg);
      log.error(`reconcileState failed for ${phoneDigits} [${errorCode}]: ${msg}`);
      return { ok: false, phoneDigits, errorCode };
    } finally {
      this.activeLocks.delete(phoneDigits);
    }
  }
}

export const fleetReconnectService = new FleetReconnectService();
