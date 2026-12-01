// @ts-nocheck
import logger from '../../utils/logger.js';
import { DH2_LANDLORD_TEMPLATES, PRIMARY_MASTER_PHONE, computeAntiBanDelayMs, computeSimWarmupPolicy, isDubaiBusinessHours, isFridayPrayerPause, isPhoneSuppressed, isPrimaryMasterAccount, normalizePhoneDigits, rotateTemplate } from './leasingSimOutreachFormula.js';
import { NinaLandlordCampaignService } from '../nina/ninaLandlordCampaignService.js';
import { scheduleHunter3TouchCadence } from './dh2OutreachGovernanceService.js';

const log = logger;

export async function executeLindaOutreachHelper(pool: any, input: {
    recipients: Array<{ phone: string; ownerName?: string; cluster?: string; unitRef?: string; bedrooms?: string }>;
    templates?: string[];
    dryRun?: boolean;
    respectBusinessHours?: boolean;
    scheduleCadence?: boolean;
    simActivatedAtMap?: Record<string, Date | string>;
    dbOverride?: any;
  }) {
    if (!input.dryRun && process.env.LINDA_OUTREACH_PAUSED !== 'false') {
      log.warn('[CIRCUIT BREAKER] All outreach campaigns are currently paused by MD.');
      return { total: 0, sent: 0, dryRunCount: 0, dncSuppressedCount: 0, dispatched: 0, scheduled: 0, suppressed: input.recipients.length, failed: 0, activeSimCount: 0, policyViolations: ['GLOBAL_OUTREACH_PAUSED'], primaryMasterProtected: PRIMARY_MASTER_PHONE, plan: [] };
    }
    const templates = input.templates?.length ? input.templates : DH2_LANDLORD_TEMPLATES;
    const hunterAccounts = pool.listPoolAccounts().filter(a => !isPrimaryMasterAccount(a));
    const connectedHunters = hunterAccounts.filter(a => a.isConnected);
    const activeHunters = connectedHunters.length ? connectedHunters : hunterAccounts;
    const availableHunterPhones = activeHunters.filter(a => {
      const warmup = computeSimWarmupPolicy(input.simActivatedAtMap?.[a.phoneNumber]);
      return a.hourlySent < Math.min(a.hourlyLimit, warmup.hourlyCap);
    }).map(a => a.phoneNumber);
    const fridayPause = isFridayPrayerPause();
    const outsideHours = input.respectBusinessHours !== false && (!isDubaiBusinessHours() || fridayPause);

    const plan: Array<{
      to: string; assignedSim: string; delayMs: number; message: string;
      status: 'sent' | 'dry_run' | 'queued_outside_hours' | 'no_connected_sim' | 'rate_capped' | 'dnc_suppressed' | 'error';
      error?: string;
    }> = [];

    for (let i = 0; i < input.recipients.length; i++) {
      const target = input.recipients[i];
      const cleanTo = normalizePhoneDigits(target.phone);
      const delayMs = i === 0 ? 0 : computeAntiBanDelayMs();
      const message = rotateTemplate('dh2-landlord-outreach', templates)
        .replace(/\{\{ownerName\}\}/g, target.ownerName || 'Valued Owner')
        .replace(/\{\{cluster\}\}/g, target.cluster || 'DAMAC Hills 2')
        .replace(/\{\{unitRef\}\}/g, target.unitRef || 'your villa/townhouse')
        .replace(/\{\{bedrooms\}\}/g, target.bedrooms || '3');

      if (await isPhoneSuppressed(cleanTo, input.dbOverride)) {
        plan.push({ to: cleanTo, assignedSim: 'none', delayMs: 0, message, status: 'dnc_suppressed', error: 'Global DNC opt-out active' });
        continue;
      }
      const now = Date.now();
      const eligibleHunters = pool.listPoolAccounts()
        .filter(a => !isPrimaryMasterAccount(a))
        .filter(a => !connectedHunters.length || a.isConnected)
        .filter(a => (pool.simErrorCooldownUntil.get(a.phoneNumber) ?? 0) <= now)
        .filter(a => {
          const warmup = computeSimWarmupPolicy(input.simActivatedAtMap?.[a.phoneNumber]);
          return a.hourlySent < Math.min(a.hourlyLimit, warmup.hourlyCap);
        })
        .map(a => a.phoneNumber);
      const selectedSim = pool.rotator.selectBestAccount(eligibleHunters);
      if (!selectedSim) {
        plan.push({ to: cleanTo, assignedSim: 'none', delayMs, message, status: 'rate_capped', error: 'All 9 Hunter SIMs at warmup/hourly anti-ban cap' });
        continue;
      }
      if (input.dryRun) {
        pool.rotator.recordSend(selectedSim);
        plan.push({ to: cleanTo, assignedSim: selectedSim, delayMs, message, status: 'dry_run' });
        continue;
      }
      if (outsideHours) {
        plan.push({ to: cleanTo, assignedSim: selectedSim, delayMs, message, status: 'queued_outside_hours', error: fridayPause ? 'Friday prayer pause (12:00–14:30 GST)' : undefined });
        continue;
      }
      const ninaAuth = NinaLandlordCampaignService.validateOutreachAuthorization({ campaignId: 'camp-damac-hills-2', partId: 'part-1-discovery-greeting', recipientPhone: cleanTo, messageText: message, senderPhone: selectedSim });
      if (!ninaAuth.authorized) {
        plan.push({ to: cleanTo, assignedSim: 'none', delayMs: 0, message, status: 'dnc_suppressed', error: ninaAuth.reason });
        continue;
      }
      const account = pool.findAccount(selectedSim)!;
      const engine = pool.getEngineForAccount(account);
      if (!engine.isConnected()) {
        plan.push({ to: cleanTo, assignedSim: selectedSim, delayMs, message, status: 'no_connected_sim', error: `Hunter SIM ${selectedSim} not paired yet` });
        continue;
      }
      if (delayMs > 0) await new Promise(resolve => setTimeout(resolve, delayMs));
      try {
        await engine.sendMessage(cleanTo, message);
        pool.rotator.recordSend(selectedSim);
        if (input.scheduleCadence !== false) {
          await scheduleHunter3TouchCadence({
            landlordPhone: cleanTo, ownerName: target.ownerName, cluster: target.cluster || 'DAMAC Hills 2',
            unitRef: target.unitRef || 'TBD', bedrooms: target.bedrooms, hunterSimPhone: selectedSim, dbOverride: input.dbOverride,
          });
        }
        plan.push({ to: cleanTo, assignedSim: selectedSim, delayMs, message, status: 'sent' });
      } catch (err) {
        pool.simErrorCooldownUntil.set(selectedSim, Date.now() + 60_000);
        plan.push({ to: cleanTo, assignedSim: selectedSim, delayMs, message, status: 'error', error: err instanceof Error ? err.message : 'Send failed' });
      }
    }

    return {
      total: plan.length, sent: plan.filter(p => p.status === 'sent').length,
      dryRunCount: plan.filter(p => p.status === 'dry_run').length,
      dncSuppressedCount: plan.filter(p => p.status === 'dnc_suppressed').length,
      connectedHunterSims: connectedHunters.length, primaryMasterProtected: PRIMARY_MASTER_PHONE,
      outsideDubaiHours: outsideHours, fridayPrayerPauseActive: fridayPause, plan,
    };
  }
