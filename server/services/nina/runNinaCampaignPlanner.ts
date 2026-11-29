import fs from 'node:fs';
import path from 'node:path';
import { NinaCampaignAntiBanScheduler } from './ninaCampaignAntiBanScheduler.js';
import { loadLocalDh2RegistryContacts } from '../whatsapp/dh2WarmLocalRegistryLoader.js';

async function main(): Promise<void> {
  const candidates: Array<{
    phone: string;
    ownerName: string;
    cluster: string;
    bedrooms: string;
  }> = [];
  const seen = new Set<string>();

  // 1. Warm Landlords
  const localWarm = loadLocalDh2RegistryContacts(new Date());
  for (const c of localWarm) {
    if (c.role !== 'LANDLORD') continue;
    const p = c.e164 || c.phone;
    if (seen.has(p)) continue;
    seen.add(p);
    candidates.push({
      phone: p,
      ownerName: c.name || 'Valued Landlord',
      cluster: c.cluster || 'DAMAC Hills 2',
      bedrooms: c.bedrooms || '3',
    });
  }

  // 2. Vardon Outreach Landlords
  const vPath = path.resolve(process.cwd(), 'data/outreach/outreach-vardon-2026-11-16.csv');
  if (fs.existsSync(vPath)) {
    const lines = fs.readFileSync(vPath, 'utf8').split('\n').filter(Boolean).slice(1);
    for (const l of lines) {
      const parts = l.split(',');
      if (parts.length < 6) continue;
      const num = parts[5].replace(/["']/g, '').trim();
      if (!num || num.length < 9) continue;
      const clean = num.startsWith('+') ? num : `+${num}`;
      if (seen.has(clean)) continue;
      seen.add(clean);
      candidates.push({
        phone: clean,
        ownerName: parts[2]?.replace(/["']/g, '').trim() || 'Vardon Property Owner',
        cluster: 'Vardon',
        bedrooms: '3',
      });
    }
  }

  const scheduler = new NinaCampaignAntiBanScheduler();
  const plan = await scheduler.planCampaignSchedule(candidates, '2026-11-30');
  scheduler.savePlanToVault(plan);

  console.log('================================================================');
  console.log('FULL FLEET CAMPAIGN PLAN GENERATED (PENDING MD APPROVAL)');
  console.log(`Plan ID:                  ${plan.planId}`);
  console.log(`Total Property Owners:    ${plan.totalOwners}`);
  console.log(`Fleet Daily Capacity:     ${plan.fleetCapacityDaily} sends/day across all 7 accounts`);
  console.log(`Total Days Needed:        ${plan.totalDaysNeeded} days`);
  console.log(`Day 1 Date:               ${plan.days[0]?.dateIso} (Planned sends: ${plan.days[0]?.totalPlannedSends})`);
  console.log('Day 1 Allocation:', JSON.stringify(plan.days[0]?.allocationByAccount, null, 2));
  console.log('Saved safely to data/campaign-workspace/nina-full-campaign-plan.json');
  console.log('Strict Zero Send Enforcement: Active (PENDING_MD_APPROVAL mode)');
  console.log('================================================================');
}

main().catch(err => {
  console.error('Plan generation failed:', err);
});
