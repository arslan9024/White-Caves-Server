/**
 * syncAkoyaPmsToPrisma.ts
 * Idempotent bulk sync from Akoya-Oxygen-PMS (DB_Properties + DB_Owners) into MongoDB Prisma Property & Lead.
 * Usage: npx tsx server/scripts/syncAkoyaPmsToPrisma.ts
 */
import 'dotenv/config';
import { PrismaClient, type Prisma } from '@prisma/client';
const prisma = new PrismaClient();
import { createAkoyaSheetsClient } from '../services/whatsapp/dh2AkoyaSheetIngestor.js';
import { AKOYA_PMS_SHEET_ID } from '../services/google/aiSaritaSheetsService.js';

interface OwnerRow {
  name: string;
  phone: string | null;
  email: string | null;
  purchasePriceAed: number | null;
  askingPriceAed: number | null;
  dubaiRestOtp: string | null;
}

const cleanStr = (v: unknown): string => {
  const s = String(v ?? '').trim();
  return s === '0' || s === '' ? '' : s;
};

const parseNum = (v: unknown): number | null => {
  const n = Number(String(v ?? '').replace(/[^0-9.-]/g, ''));
  return Number.isFinite(n) && n > 0 ? n : null;
};

async function main() {
  const systemUser = await prisma.user.findFirst({
    orderBy: { createdAt: 'asc' },
    select: { id: true, email: true },
  });
  if (!systemUser) {
    throw new Error('No User found in MongoDB to own synced Property records.');
  }

  console.log(`Using system owner: ${systemUser.email} (${systemUser.id})`);
  const sheets = createAkoyaSheetsClient(false);

  console.log(`Fetching DB_Properties and DB_Owners from ${AKOYA_PMS_SHEET_ID}...`);
  const [propRes, ownerRes] = await Promise.all([
    sheets.spreadsheets.values.get({ spreadsheetId: AKOYA_PMS_SHEET_ID, range: 'DB_Properties!A1:J15000' }),
    sheets.spreadsheets.values.get({ spreadsheetId: AKOYA_PMS_SHEET_ID, range: 'DB_Owners!A1:L15000' }),
  ]);

  const propRows = propRes.data.values ?? [];
  const ownerRows = ownerRes.data.values ?? [];
  console.log(`Fetched ${Math.max(0, propRows.length - 1)} DB_Properties rows, ${Math.max(0, ownerRows.length - 1)} DB_Owners rows.`);

  const ownersByPNum = new Map<string, OwnerRow>();
  for (let i = 1; i < ownerRows.length; i++) {
    const r = ownerRows[i];
    const pNum = cleanStr(r[0]);
    if (!pNum) continue;
    const mobile = cleanStr(r[4]) || cleanStr(r[2]) || cleanStr(r[5]);
    ownersByPNum.set(pNum, {
      name: cleanStr(r[1]) || `Owner ${pNum}`,
      phone: mobile || null,
      email: cleanStr(r[3]) || null,
      purchasePriceAed: parseNum(r[8]),
      askingPriceAed: parseNum(r[9]),
      dubaiRestOtp: cleanStr(r[10]) || null,
    });
  }

  const existingProps = await prisma.property.findMany({
    where: { pNumber: { not: null } },
    select: { id: true, pNumber: true },
  });
  const existingPNums = new Set(existingProps.map((p) => p.pNumber as string));
  console.log(`Existing Property records with pNumber: ${existingPNums.size}`);

  const toCreateProps: Prisma.PropertyCreateManyInput[] = [];
  const pNumToRowMeta = new Map<string, { owner: OwnerRow | undefined; clusterName: string }>();

  for (let i = 1; i < propRows.length; i++) {
    const r = propRows[i];
    const pNumber = cleanStr(r[0]);
    if (!pNumber || existingPNums.has(pNumber)) continue;
    existingPNums.add(pNumber);

    const building = cleanStr(r[1]) || 'DAMAC Hills 2';
    const plotNo = cleanStr(r[2]).replace(/-+$/, '');
    const layoutCode = Number(r[3]) || 0;
    const statusCode = Number(r[4]) || 0;
    const viewCode = Number(r[5]) || 0;
    const actualAreaSqFt = parseNum(r[9]);
    const owner = ownersByPNum.get(pNumber);

    pNumToRowMeta.set(pNumber, { owner, clusterName: building });
    toCreateProps.push({
      title: `${building} — ${pNumber}`,
      slug: `akoya-${pNumber.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
      description: `DAMAC Hills 2 (${building}) property ${pNumber}`,
      type: 'VILLA',
      purpose: statusCode === 1 || statusCode === 6 ? 'RENT' : 'SALE',
      price: owner?.askingPriceAed ?? owner?.purchasePriceAed ?? 0,
      location: 'DAMAC Hills 2, Dubai',
      community: 'DAMAC Hills 2',
      area: actualAreaSqFt ? String(actualAreaSqFt) : null,
      bedrooms: Number(r[8]) || 3,
      bathrooms: 3,
      userId: systemUser.id,
      pNumber,
      buildingName: building,
      clusterName: building,
      cluster: 'DAMAC_HILLS_2',
      plotNumber: plotNo || null,
      municipalityNo: plotNo || null,
      unitDoorNotation: pNumber,
      unitNumber: pNumber,
      statusCode,
      layoutCode,
      viewCode,
      actualAreaSqFt,
      purchasePriceAed: owner?.purchasePriceAed ?? null,
      askingPriceAed: owner?.askingPriceAed ?? null,
      dubaiRestOtp: owner?.dubaiRestOtp ?? null,
      vacancyStatus: statusCode === 1 || statusCode === 2 || statusCode === 6 ? 'VACANT' : 'OCCUPIED',
      promotedFromSheet: false,
      legacyRawMeta: {
        sheetRowIndex: i + 1,
        unitNumber: pNumber,
        clusterNumber: String(layoutCode || ''),
        ownerMobile: owner?.phone ?? null,
        occupancyStatus: statusCode === 1 || statusCode === 2 || statusCode === 6 ? 'VACANT' : 'OCCUPIED',
      },
    });
  }

  const CHUNK_SIZE = 500;
  let createdPropsCount = 0;
  for (let i = 0; i < toCreateProps.length; i += CHUNK_SIZE) {
    const chunk = toCreateProps.slice(i, i + CHUNK_SIZE);
    const res = await prisma.property.createMany({ data: chunk });
    createdPropsCount += res.count;
    console.log(`Inserted Property chunk ${i / CHUNK_SIZE + 1}: +${res.count} (total ${createdPropsCount})`);
  }

  // Create ICE_COLD Leads for newly created properties that have no Lead yet
  const allSyncedProps = await prisma.property.findMany({
    where: { pNumber: { not: null } },
    select: { id: true, pNumber: true, leads: { select: { id: true }, take: 1 } },
  });

  const toCreateLeads = allSyncedProps
    .filter((p) => p.leads.length === 0 && p.pNumber)
    .map((p) => {
      const meta = pNumToRowMeta.get(p.pNumber as string);
      const owner = meta?.owner ?? ownersByPNum.get(p.pNumber as string);
      return {
        name: owner?.name || `Owner ${p.pNumber}`,
        phone: owner?.phone || null,
        email: owner?.email || null,
        status: 'ICE_COLD',
        scoreTier: 'cold',
        source: 'AKOYA_PMS',
        propertyId: p.id,
        assignedToId: systemUser.id,
      };
    });

  let createdLeadsCount = 0;
  for (let i = 0; i < toCreateLeads.length; i += CHUNK_SIZE) {
    const chunk = toCreateLeads.slice(i, i + CHUNK_SIZE);
    const res = await prisma.lead.createMany({ data: chunk });
    createdLeadsCount += res.count;
    console.log(`Inserted Lead chunk ${i / CHUNK_SIZE + 1}: +${res.count} (total ${createdLeadsCount})`);
  }

  const finalPropCount = await prisma.property.count();
  const finalLeadCount = await prisma.lead.count();
  console.log(`Sync complete! Created ${createdPropsCount} properties, ${createdLeadsCount} leads.`);
  console.log(`Total MongoDB counts -> Property: ${finalPropCount}, Lead: ${finalLeadCount}`);
  await prisma.$disconnect();
}

main().catch((err) => {
  console.error('Sync failed:', err);
  process.exit(1);
});
