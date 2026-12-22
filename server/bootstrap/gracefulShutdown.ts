import { pauseCampaignsOnShutdown } from '../services/whatsapp/lindaCampaignExecutor.js';
import { fleetShutdownDrain } from '../services/whatsapp/fleetShutdownDrain.service.js';

/**
 * Graceful shutdown handler for SIGTERM/SIGINT (Point 34).
 */
export function registerGracefulShutdown(
  closeHttp: () => Promise<void>,
  closeDb: () => Promise<void>,
  onExit: (code: number) => void = (code: any) => process.exit(code)
): () => Promise<void> {
  let shuttingDown = false;
  const shutdown = async () => {
    if (shuttingDown) return;
    shuttingDown = true;
    pauseCampaignsOnShutdown();
    await fleetShutdownDrain.drainAll('SHUTDOWN');
    try {
      await closeHttp();
      await closeDb();
      onExit(0);
    } catch {
      onExit(1);
    }
  };
  process.once('SIGTERM', () => void shutdown());
  process.once('SIGINT', () => void shutdown());
  return shutdown;
}
