/**
 * fleetShutdownDrain.service.ts — Graceful SIGINT/SIGTERM/SIGUSR2 Puppeteer drain.
 * AEG-042 (<350 lines) | AEG-046 (OOP Service)
 */

import { createLogger } from '../../utils/logger.js';
import { SHUTDOWN_DRAIN_TIMEOUT_MS } from './sessionPersistence.constants.js';
import { sessionVaultService, type SessionVaultService } from './sessionVault.service.js';

const log = createLogger('FleetShutdownDrain');

export interface DrainableWhatsAppClient {
  e164: string;
  isReady: boolean;
  destroy: () => Promise<void>;
}

export type FleetDrainState = 'RUNNING' | 'DRAINING' | 'STOPPED';

export class FleetShutdownDrainService {
  private state: FleetDrainState = 'RUNNING';
  private registered = false;
  private readonly clients = new Map<string, DrainableWhatsAppClient>();

  constructor(private readonly vault: SessionVaultService = sessionVaultService) {}

  getState(): FleetDrainState {
    return this.state;
  }

  isDraining(): boolean {
    return this.state !== 'RUNNING';
  }

  registerClient(client: DrainableWhatsAppClient): void {
    this.clients.set(client.e164, client);
  }

  unregisterClient(e164: string): void {
    this.clients.delete(e164);
  }

  /**
   * Registers idempotent process hooks for SIGINT, SIGTERM, and SIGUSR2 (nodemon).
   */
  register(onExit: (code: number) => void = (code) => { process.exitCode = code; }): void {
    if (this.registered) return;
    this.registered = true;

    const handleSignal = (signal: NodeJS.Signals) => {
      void this.drainAll(signal).then(() => {
        if (signal === 'SIGUSR2') {
          process.kill(process.pid, 'SIGUSR2');
        } else {
          onExit(0);
        }
      });
    };

    process.once('SIGINT', () => handleSignal('SIGINT'));
    process.once('SIGTERM', () => handleSignal('SIGTERM'));
    process.once('SIGUSR2', () => handleSignal('SIGUSR2'));
  }

  /**
   * Transitions fleet to DRAINING, destroys all active Puppeteer clients within
   * SHUTDOWN_DRAIN_TIMEOUT_MS, and takes a final atomic snapshot of READY sessions.
   */
  async drainAll(signal: string = 'SIGTERM'): Promise<void> {
    if (this.state !== 'RUNNING') return;
    this.state = 'DRAINING';

    const activeClients = Array.from(this.clients.values());
    const readyE164s = activeClients.filter((c) => c.isReady).map((c) => c.e164);

    log.info('Draining active WhatsApp clients', { signal, clientCount: activeClients.length });

    const destroyAll = Promise.allSettled(activeClients.map((c) => c.destroy())).then(() => true as const);
    const timeout = new Promise<false>((resolve) => {
      setTimeout(() => resolve(false), SHUTDOWN_DRAIN_TIMEOUT_MS).unref();
    });

    const completedInTime = await Promise.race([destroyAll, timeout]);

    if (completedInTime) {
      await Promise.allSettled(readyE164s.map((e164) => this.vault.createAtomicSnapshot(e164)));
    } else {
      log.warn(
        'Shutdown drain timed out before all clients destroyed; skipping atomic snapshots',
        { signal, timeoutMs: SHUTDOWN_DRAIN_TIMEOUT_MS, readyCount: readyE164s.length },
      );
    }
    this.state = 'STOPPED';
  }
}

export const fleetShutdownDrain = new FleetShutdownDrainService();
