import fs from 'node:fs';
import path from 'node:path';
import { NinaConversationAuditor } from './ninaConversationAuditor.js';
import { NinaLandlordCampaignService } from './ninaLandlordCampaignService.js';
import { loadLocalDh2RegistryContacts } from '../whatsapp/dh2WarmLocalRegistryLoader.js';

interface RawOwnerInput {
  ownerPhone: string;
  ownerName: string;
  cluster: string;
  bedrooms: string;
  notes?: string;
  leaseEndDate?: string;
  daysUntilExpiry?: number | null;
}

function runAudit(): void {
  const auditor = new NinaConversationAuditor();
  const campaignService = new NinaLandlordCampaignService(auditor);
  const candidates: RawOwnerInput[] = [];
  const seenPhones = new Set<string>();

  // 1. Ingest Warm Contacts from DH2 Registry
  const localWarm = loadLocalDh2RegistryContacts(new Date());
  for (const c of localWarm) {
    if (c.role !== 'LANDLORD') continue;
    const cleanPhone = c.e164 || c.phone;
    if (seenPhones.has(cleanPhone)) continue;
    seenPhones.add(cleanPhone);

    const isRenewalWindow = c.daysUntilExpiry !== null && c.daysUntilExpiry <= 90 && c.daysUntilExpiry >= 0;
    candidates.push({
      ownerPhone: cleanPhone,
      ownerName: c.name || 'Valued Landlord',
      cluster: c.cluster || 'DAMAC Hills 2',
      bedrooms: c.bedrooms || '3',
      leaseEndDate: c.leaseEndDate || undefined,
      daysUntilExpiry: c.daysUntilExpiry,
      notes: isRenewalWindow ? 'Active lease renewal window' : 'DH2 Property Owner',
    });
  }

  // 2. Ingest Owners from Vardon Outreach Records
  const vardonCsvPath = path.resolve(process.cwd(), 'data/outreach/outreach-vardon-2026-11-16.csv');
  if (fs.existsSync(vardonCsvPath)) {
    const lines = fs.readFileSync(vardonCsvPath, 'utf8').split('\n').filter(Boolean).slice(1);
    for (const l of lines) {
      const parts = l.split(',');
      if (parts.length < 6) continue;
      const rawNum = parts[5].replace(/["']/g, '').trim();
      if (!rawNum || rawNum.length < 9) continue;
      const cleanPhone = rawNum.startsWith('+') ? rawNum : `+${rawNum}`;
      if (seenPhones.has(cleanPhone)) continue;
      seenPhones.add(cleanPhone);

      const name = parts[2]?.replace(/["']/g, '').trim() || 'Vardon Property Owner';
      const statusNote = parts[6]?.replace(/["']/g, '').trim() || '';

      candidates.push({
        ownerPhone: cleanPhone,
        ownerName: name,
        cluster: 'Vardon',
        bedrooms: '3',
        notes: statusNote,
      });
    }
  }

  console.log(`[NinaAudit] Total candidate DH2 owners ingested: ${candidates.length}`);

  // 3. Execute Read-Only Audit across 3 WhatsApp lines
  const auditedProfiles = auditor.auditDamacHills2Owners(candidates);

  // 4. Build Draft Batch in PENDING_MD_APPROVAL mode
  const batch = campaignService.prepareCampaignDraftBatch(auditedProfiles, {
    batchId: `batch-dh2-fleet-audit-${new Date().toISOString().slice(0, 10)}`,
  });

  campaignService.saveBatchToPendingVault(batch);

  console.log('================================================================');
  console.log(`AI NINA FLEET AUDIT COMPLETE — PENDING MD APPROVAL`);
  console.log(`Batch ID:               ${batch.batchId}`);
  console.log(`Total Drafts Prepared:  ${batch.totalDrafts}`);
  console.log(`Dispatched Count:       ${batch.dispatchedCount} (Strict Zero Send Enforcement)`);
  console.log('Stage Breakdown:', JSON.stringify(batch.breakdownByStage, null, 2));
  console.log('Sender Account Affinity:', JSON.stringify(batch.breakdownBySenderAccount, null, 2));
  console.log('================================================================');
}

runAudit();
