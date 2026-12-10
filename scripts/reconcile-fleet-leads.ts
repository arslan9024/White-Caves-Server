/**
 * CLI Runner: Reconcile WhatsApp Fleet Leads (--dry-run by default)
 * Usage: npx tsx scripts/reconcile-fleet-leads.ts --dry-run
 */

import {
  buildLiveFleetSessions,
  fleetLeadReconcilerService,
} from '../server/services/whatsapp/fleetLeadReconciler.service.js';
import { sheetIceColdSyncService } from '../server/services/leads/sheetIceColdSync.service.js';

async function main(): Promise<void> {
  const dryRun = !process.argv.includes('--live');
  console.info(`[reconcile-fleet-leads] Starting fleet reconciliation (dryRun=${dryRun})...`);

  const sheetSummary = await sheetIceColdSyncService.syncFromGoogleSheet({ dryRun });
  const sessions = buildLiveFleetSessions();
  const fleetSummary = await fleetLeadReconcilerService.reconcileFleet(sessions, { dryRun });

  console.info('[reconcile-fleet-leads] Sheet Summary:', JSON.stringify(sheetSummary, null, 2));
  console.info('[reconcile-fleet-leads] Fleet Summary:', JSON.stringify(fleetSummary, null, 2));
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('[reconcile-fleet-leads] Fatal error:', err);
    process.exit(1);
  });
