/**
 * 02:00 Asia/Dubai Midnight WhatsApp Fleet Lead Reconciliation Cron
 * AEGIS V6.0: AEG-042 (<350 lines)
 */
import cron from 'node-cron';
import type { CronJobId } from './scheduler.types.js';
import {
  buildLiveFleetSessions,
  fleetLeadReconcilerService,
} from '../whatsapp/fleetLeadReconciler.service.js';
import { sheetIceColdSyncService } from '../leads/sheetIceColdSync.service.js';

export function registerFleetReconcileJob(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  jobs: Map<CronJobId, any>,
  runJob: (id: CronJobId, label: string, fn: () => Promise<Record<string, unknown>>) => Promise<void>,
): void {
  const id: CronJobId = 'fleet-lead-reconcile' as CronJobId;
  const cronExpression = '0 2 * * *';
  const timezone = 'Asia/Dubai';

  const task = cron.schedule(
    cronExpression,
    async () => {
      await runJob(id, 'midnight fleet lead reconciliation', async () => {
        const sheetSummary = await sheetIceColdSyncService.syncFromGoogleSheet({ dryRun: false });
        const sessions = buildLiveFleetSessions();
        const fleetSummary = await fleetLeadReconcilerService.reconcileFleet(sessions, {
          dryRun: false,
        });
        return { sheetSummary, fleetSummary };
      });
    },
    { timezone },
  );

  jobs.set(id, {
    id,
    name: 'Midnight Fleet Lead Reconciliation',
    cronExpression,
    timezone,
    task,
    lastRunAt: null,
    lastStatus: null,
    lastError: null,
    lastDurationMs: null,
    runsCount: 0,
  });
}
