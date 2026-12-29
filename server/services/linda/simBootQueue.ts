/**
 * Linda 10-SIM Staggered Boot Queue (AEG-043 / AI Resilience)
 * Prevents thundering herd and WhatsApp anti-abuse rate limits (TURING-HARDWARE-FAILFAST-020).
 * Primary Master boots first, then Hunter SIMs 1-9 sequentially with jitter.
 */

import { createLogger } from '../../utils/logger.js';

const log = createLogger('SimBootQueue');

export interface SimBootConfig {
  phoneDigits: string;
  label: string;
  isPrimary: boolean;
}

export interface SimBootResult {
  phoneDigits: string;
  label: string;
  status: 'READY' | 'FAILED';
  bootedAtMs: number;
  error?: string;
}

const BASE_DELAY_MS = 15_000;
const JITTER_MAX_MS = 5_000;

function randomJitter(): number {
  return Math.floor(Math.random() * JITTER_MAX_MS);
}

/**
 * Boot SIMs sequentially with staggered delays.
 * Primary Master goes first with no delay; Hunter SIMs follow with index * 15s + jitter.
 */
export async function bootSimsStaggered(
  sims: SimBootConfig[],
  healthCheck: (phoneDigits: string) => Promise<boolean>,
): Promise<SimBootResult[]> {
  const sorted = [...sims].sort((a, b) => (a.isPrimary ? -1 : b.isPrimary ? 1 : 0));
  const results: SimBootResult[] = [];

  for (let i = 0; i < sorted.length; i++) {
    const sim = sorted[i];
    const delay = i === 0 ? 0 : i * BASE_DELAY_MS + randomJitter();

    if (delay > 0) {
      log.info(`Waiting ${delay}ms before booting SIM ${sim.label} (${sim.phoneDigits})...`);
      await new Promise((resolve) => setTimeout(resolve, delay));
    }

    const bootStart = Date.now();
    try {
      log.info(`Booting SIM ${sim.label} (${sim.phoneDigits})...`);
      const healthy = await healthCheck(sim.phoneDigits);
      if (!healthy) {
        throw new Error(`Health check failed for SIM ${sim.phoneDigits}`);
      }
      results.push({
        phoneDigits: sim.phoneDigits,
        label: sim.label,
        status: 'READY',
        bootedAtMs: Date.now() - bootStart,
      });
      log.info(`SIM ${sim.label} booted successfully in ${Date.now() - bootStart}ms`);
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      log.error(`SIM ${sim.label} boot FAILED: ${errorMessage}`);
      results.push({
        phoneDigits: sim.phoneDigits,
        label: sim.label,
        status: 'FAILED',
        bootedAtMs: Date.now() - bootStart,
        error: errorMessage,
      });
      // Fail-fast: do NOT retry in a loop (TURING-HARDWARE-FAILFAST-020)
    }
  }

  const readyCount = results.filter((r) => r.status === 'READY').length;
  log.info(`SIM Boot Complete: ${readyCount}/${sorted.length} SIMs READY`);
  return results;
}
