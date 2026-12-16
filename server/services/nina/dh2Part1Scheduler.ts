import { createLogger } from '../../utils/logger.js';
import { maskPhoneContact } from '../../middleware/privacySanitizer.fp.js';
import { lindaCampaignGuard } from '../whatsapp/lindaCampaignGuard.service.js';
import { reserveHealthyDispatchSim, type DispatchSimCandidate } from '../whatsapp/fleet/fleetDispatchSelector.fp.js';
import { runDh2Part1Tick, type Part1TickResult } from './dh2Part1LiveRunner.js';

const log = createLogger('Dh2Part1Scheduler');

let runnerTimer: ReturnType<typeof setInterval> | null = null;
let tickInFlight = false;
const dh2SimReservations = new Map<string, number>();

export async function triggerDh2Part1TickNow(
  candidates?: readonly DispatchSimCandidate[],
): Promise<Part1TickResult | null> {
  if (tickInFlight) return null;
  if (!lindaCampaignGuard.isLaneEligible('dh2-part-1')) {
    return null;
  }
  if (candidates && candidates.length > 0) {
    const reservation = reserveHealthyDispatchSim(candidates, dh2SimReservations);
    if (!reservation.ok) {
      if (reservation.earliestNextEligibleAtMs !== null) {
        lindaCampaignGuard.setLaneSleepUntil('dh2-part-1', reservation.earliestNextEligibleAtMs);
      }
      return null;
    }
  }
  tickInFlight = true;
  try {
    const result = await runDh2Part1Tick();
    if (result?.action === 'sent') {
      const pacing = lindaCampaignGuard.recordLaneDispatch({
        laneKey: 'dh2-part-1',
        dailyQuota: 12,
        sentToday: result.todaySentCount,
      });
      const maskedSim = maskPhoneContact(result.senderSim ?? 'fleet') ?? '****';
      log.info(
        `[DH2 Part 1] Next eligible window for ${maskedSim} in ${Math.round(pacing.jitteredDelayMs / 60_000)}m (sentToday=${result.todaySentCount})`,
      );
    }
    return result;
  } catch (err: unknown) {
    log.warn('[DH2 Part 1] Tick error:', err instanceof Error ? err.message : String(err));
    return null;
  } finally {
    tickInFlight = false;
  }
}

/**
 * Starts the paced background DH2 Part 1 runner (polls every 60s, dispatches via dynamic-quota-spread).
 */
export function startDh2Part1LiveRunner(intervalMs = 60_000): void {
  if (runnerTimer) return;
  log.info('[DH2 Part 1] Live Runner initialized (pacing: dynamic-quota-spread (09:30–19:30 GST curfew), strictly gated by area-campaign-targets.json).');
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
