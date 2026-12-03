import fs from 'node:fs';
import path from 'node:path';
import { NinaCampaignAntiBanScheduler } from './ninaCampaignAntiBanScheduler.js';
import { loadLocalDh2RegistryContacts } from '../whatsapp/dh2WarmLocalRegistryLoader.js';

function normalizePhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (!digits || digits.length < 9) return '';
  return digits.startsWith('971') ? `+${digits}` : `+971${digits.replace(/^0+/, '')}`;
}

async function main(): Promise<void> {
  const candidates: Array<{
    phone: string;
    ownerName: string;
    cluster: string;
    bedrooms: string;
  }> = [];
  const seen = new Set<string>();

  // 1. Warm Landlords (local registry)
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

  // 2. Vardon Outreach CSVs
  const outreachDir = path.resolve(process.cwd(), 'data/outreach');
  if (fs.existsSync(outreachDir)) {
    const csvFiles = fs.readdirSync(outreachDir).filter((f: any) => f.endsWith('.csv'));
    for (const csvFile of csvFiles) {
      const lines = fs.readFileSync(path.join(outreachDir, csvFile), 'utf8')
        .split('\n').filter(Boolean).slice(1);
      for (const l of lines) {
        const parts = l.split(',');
        if (parts.length < 6) continue;
        const num = parts[5].replace(/["']/g, '').trim();
        const clean = normalizePhone(num);
        if (!clean || seen.has(clean)) continue;
        seen.add(clean);
        candidates.push({
          phone: clean,
          ownerName: parts[2]?.replace(/["']/g, '').trim() || 'Vardon Property Owner',
          cluster: 'Vardon',
          bedrooms: '3',
        });
      }
    }
  }

  // 3. Akoya-Oxygen Full Snapshot (7k+ owners from Google Sheets 'ProjectsInD2')
  const snapshotsDir = path.resolve(process.cwd(), 'data/outreach/snapshots');
  if (fs.existsSync(snapshotsDir)) {
    const snapFiles = fs.readdirSync(snapshotsDir)
      .filter((f: any) => f.endsWith('.json'))
      .sort()
      .reverse(); // latest snapshot first
    for (const sFile of snapFiles) {
      try {
        const doc = JSON.parse(fs.readFileSync(path.join(snapshotsDir, sFile), 'utf8'));
        const owners = Array.isArray(doc?.owners) ? doc.owners : [];
        for (const o of owners) {
          const nums: string[] = Array.isArray(o?.numbers) ? o.numbers : [o?.key];
          const ownerName = String(o?.name || 'DH2 Property Owner').trim();
          const cluster = Array.isArray(o?.projects) && o.projects[0]
            ? String(o.projects[0])
            : 'DAMAC Hills 2';
          for (const n of nums) {
            const clean = normalizePhone(String(n || ''));
            if (!clean || seen.has(clean)) continue;
            seen.add(clean);
            candidates.push({ phone: clean, ownerName, cluster, bedrooms: '3' });
          }
        }
      } catch { /* skip corrupt snapshot */ }
      break; // only use latest snapshot to avoid duplicates
    }
  }

  // 4. Local owners.json + contacts.json
  for (const fname of ['owners.json', 'contacts.json']) {
    const fpath = path.resolve(process.cwd(), 'data/local', fname);
    if (!fs.existsSync(fpath)) continue;
    try {
      const doc = JSON.parse(fs.readFileSync(fpath, 'utf8'));
      const records = Array.isArray(doc?.records) ? doc.records : [];
      for (const r of records) {
        const clean = normalizePhone(String(r.primaryPhone || r.phone || ''));
        if (!clean || seen.has(clean)) continue;
        seen.add(clean);
        candidates.push({
          phone: clean,
          ownerName: String(r.name || r.ownerName || 'Valued Landlord').trim(),
          cluster: String(r.cluster || r.project || 'DAMAC Hills 2'),
          bedrooms: String(r.bedrooms || '3'),
        });
      }
    } catch { /* skip */ }
  }

  console.log(`Loaded ${candidates.length} unique candidates from ${seen.size} unique phones.`);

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

main().catch((err: any) => {
  console.error('Plan generation failed:', err);
});
