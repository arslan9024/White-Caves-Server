/**
 * fleetShutdownDrain.service.ts — Graceful SIGINT/SIGTERM/SIGUSR2 Puppeteer drain.
 * AEG-042 (<350 lines) | AEG-046 (OOP Service)
 */

import { SHUTDOWN_DRAIN_TIMEOUT_MS } from './sessionPersistence.constants.js';
import { sessionVaultService, type SessionVaultService } from './sessionVault.service.js';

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

    console.info(`[FleetShutdownDrain] ${signal} received — draining ${activeClients.length} client(s)`);

    const destroyAll = Promise.allSettled(activeClients.map((c) => c.destroy()));
    const timeout = new Promise<void>((resolve) => {
      setTimeout(resolve, SHUTDOWN_DRAIN_TIMEOUT_MS).unref();
    });

    await Promise.race([destroyAll, timeout]);

    await Promise.allSettled(readyE164s.map((e164) => this.vault.createAtomicSnapshot(e164)));
    this.state = 'STOPPED';
  }
}

export const fleetShutdownDrain = new FleetShutdownDrainService();
