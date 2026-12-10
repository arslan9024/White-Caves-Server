import { createLogger } from '../../utils/logger.js';
import { runDh2Part1Tick, type Part1TickResult } from './dh2Part1LiveRunner.js';

const log = createLogger('Dh2Part1Scheduler');

let runnerTimer: ReturnType<typeof setInterval> | null = null;
let tickInFlight = false;

export async function triggerDh2Part1TickNow(): Promise<Part1TickResult | null> {
  if (tickInFlight) return null;
  tickInFlight = true;
  try {
    return await runDh2Part1Tick();
  } catch (err: unknown) {
    log.warn('[DH2 Part 1] Tick error:', err instanceof Error ? err.message : String(err));
    return null;
  } finally {
    tickInFlight = false;
  }
}

/**
 * Starts the paced background DH2 Part 1 runner (1 message every 55s during Dubai daytime when Part 1 === 'running').
 */
export function startDh2Part1LiveRunner(intervalMs = 55_000): void {
  if (runnerTimer) return;
  log.info(`[DH2 Part 1] Live Runner initialized (pacing: ${Math.round(intervalMs / 1000)}s, strictly gated by area-campaign-targets.json + 09:30–19:30 GST curfew).`);
  setTimeout(() => { void triggerDh2Part1TickNow(); }, 15_000).unref?.();
  runnerTimer = setInterval(() => { void triggerDh2Part1TickNow(); }, intervalMs);
  runnerTimer.unref?.();
}

export function stopDh2Part1LiveRunner(): void {
  if (runnerTimer) {
    clearInterval(runnerTimer);
    runnerTimer = null;
  }
}
