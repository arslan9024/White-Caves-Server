import { WHITE_CAVES_AE_URL } from './dh2Urls.constants.js';
/**
 * dh2PmsCampaignSync.ts
 * White Caves Real Estate LLC — DH2 Akoya-Oxygen-PMS & Henry Tenancy Sync + Segmentation
 * Standard: AEGIS Canonical Single Purpose (< 350 lines, AEG-042).
 */

import { AKOYA_PMS_SHEET_ID } from '../google/aiSaritaSheetsService.js';
import { createAkoyaSheetsClient } from './dh2AkoyaSheetIngestor.js';
import { normalizeOwnerPhone } from './outreach/OwnerPhoneNormalizer.js';
import {
  classifyLeadNameCulture,
  classifyLeadPhone,
  type LeadNameCulture,
  type LeadPhoneRegion,
} from './akoyaLeadHygiene.fp.js';

export type Dh2CampaignSegment = 'LANDLORD_RETENTION_RENEWAL' | 'TENANT_FOLLOW_UP';

export interface Dh2SegmentedContact {
  segment: Dh2CampaignSegment;
  phone: string;
  e164: string;
  name: string;
  cluster: string;
  bedrooms?: string;
  leaseExpiryDate?: string;
  daysToExpiry?: number;
  source: 'DB_Owners' | 'DB_Properties' | 'Henry_DH2_Tenancy';
  optedOut: boolean;
  isUaePhone?: boolean;
  phoneRegion?: LeadPhoneRegion;
  nameCulture?: LeadNameCulture;
}

export interface Dh2SyncSummary {
  spreadsheetId: string;
  landlords: Dh2SegmentedContact[];
  tenants: Dh2SegmentedContact[];
  skippedInvalid: number;
  skippedOptOut: number;
}

const OPT_OUT_PATTERN = /\b(stop|unsubscribe|opt[\s-]?out|do not contact|dnc|remove me)\b/i;
const PRIVATE_UNIT_PATTERN = /\b(?:unit|villa|plot|apt|apartment|house)\s*(?:no\.?|number|#)?\s*[-:]?\s*[a-z0-9-]+\b/gi;

/**
 * Enforce Public Listing Privacy: strip private unit/villa/plot numbers from broadcast copy.
 */
export function sanitizePublicListingMessage(message: string): string {
  return message
    .replace(PRIVATE_UNIT_PATTERN, 'DH2 Residence')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/**
 * Append DLD compliance footer and conversion CTA routing to whitecaves.ae + Arslan Malik (MD).
 */
export function buildCompliantDh2BroadcastMessage(
  segment: Dh2CampaignSegment,
  contact: Pick<Dh2SegmentedContact, 'name' | 'cluster' | 'daysToExpiry'>
): string {
  const clusterLabel = contact.cluster || 'DAMAC Hills 2';
  const greeting = contact.name ? `Hello ${contact.name}` : 'Hello';

  const body =
    segment === 'LANDLORD_RETENTION_RENEWAL'
      ? `${greeting}, this is White Caves Real Estate LLC regarding your ${clusterLabel} property. ` +
        `Under Dubai RERA Law No. 33/2008 (90-day renewal notice window), we offer end-to-end lease renewal, ` +
        `Ejari registration, and full property management.`
      : `${greeting}, this is White Caves Real Estate LLC. Your ${clusterLabel} tenancy is approaching renewal` +
        `${typeof contact.daysToExpiry === 'number' ? ` (${contact.daysToExpiry} days remaining)` : ''}. ` +
        `Reply RENEW to lock in your renewal or explore alternative DAMAC Hills 2 units.`;

  const raw =
    `${body} Connect with Arslan Malik (MD / Leasing Agent) via ${WHITE_CAVES_AE_URL} ` +
    `| RERA/DLD Compliant. Reply STOP to opt out.`;

  return sanitizePublicListingMessage(raw);
}

function daysUntil(dateStr?: string): number | undefined {
  if (!dateStr) return undefined;
  const parsed = Date.parse(dateStr);
  if (Number.isNaN(parsed)) return undefined;
  return Math.ceil((parsed - Date.now()) / (1000 * 60 * 60 * 24));
}

export function segmentDh2Rows(input: {
  ownersRows: string[][];
  propertiesRows: string[][];
  henryTenancyRows?: string[][];
  optedOutPhones?: Set<string>;
}): Omit<Dh2SyncSummary, 'spreadsheetId'> {
  const optedOutSet = input.optedOutPhones ?? new Set<string>();
  const seen = new Set<string>();
  const landlords: Dh2SegmentedContact[] = [];
  const tenants: Dh2SegmentedContact[] = [];
  let skippedInvalid = 0;
  let skippedOptOut = 0;

  const propertyByPNumber = new Map<string, { cluster: string; bedrooms: string }>();
  if (input.propertiesRows.length > 1) {
    const propHeader = input.propertiesRows[0].map((h) => String(h || '').trim().toLowerCase());
    const pNumIdx = propHeader.indexOf('p-number');
    const buildingIdx = propHeader.indexOf('building');
    const roomsIdx = propHeader.indexOf('rooms');
    if (pNumIdx !== -1) {
      for (const row of input.propertiesRows.slice(1)) {
        const pNum = String(row[pNumIdx] || '').trim();
        if (!pNum) continue;
        propertyByPNumber.set(pNum, {
          cluster: String((buildingIdx !== -1 ? row[buildingIdx] : '') || '').trim() || 'DAMAC Hills 2',
          bedrooms: String((roomsIdx !== -1 ? row[roomsIdx] : '') || '').trim(),
        });
      }
    }
  }

  const ingest = (
    rows: string[][],
    segment: Dh2CampaignSegment,
    source: Dh2SegmentedContact['source']
  ) => {
    if (rows.length <= 1) return;
    const header = rows[0].map((h) => String(h || '').trim().toLowerCase());
    const isAkoyaPmsFormat = header.includes('p-number') || header.includes('mobile');

    const pNumIdx = header.indexOf('p-number');
    const nameIdx = header.indexOf('name');
    const mobileIdx = header.indexOf('mobile');
    const phoneIdx = header.indexOf('phone');
    const secMobileIdx = header.indexOf('secondary mobile');
    const statusIdx = header.indexOf('responses status');
    const expiryIdx = header.indexOf('tenancy contract dates');

    for (const row of rows.slice(1)) {
      let name = '';
      let rawPhone = '';
      let cluster = 'DAMAC Hills 2';
      let bedrooms = '';
      let leaseExpiryDate = '';
      let status = '';

      if (isAkoyaPmsFormat) {
        const pNum = pNumIdx !== -1 ? String(row[pNumIdx] || '').trim() : '';
        const prop = pNum ? propertyByPNumber.get(pNum) : undefined;
        name = nameIdx !== -1 ? String(row[nameIdx] || '') : '';
        cluster = prop?.cluster || 'DAMAC Hills 2';
        bedrooms = prop?.bedrooms || '';
        leaseExpiryDate = expiryIdx !== -1 ? String(row[expiryIdx] || '') : '';
        status = statusIdx !== -1 ? String(row[statusIdx] || '') : '';

        const candidates = [
          mobileIdx !== -1 ? String(row[mobileIdx] || '') : '',
          phoneIdx !== -1 ? String(row[phoneIdx] || '') : '',
          secMobileIdx !== -1 ? String(row[secMobileIdx] || '') : '',
        ].filter((v) => v.trim() && v.trim() !== '0');
        rawPhone = candidates[0] || '';
      } else {
        [name = '', rawPhone = '', cluster = 'DAMAC Hills 2', bedrooms = '', leaseExpiryDate = '', status = ''] = row;
      }

      if (OPT_OUT_PATTERN.test(status)) {
        skippedOptOut += 1;
        continue;
      }
      const norm = normalizeOwnerPhone(rawPhone);
      if (!norm.ok || !norm.digits) {
        skippedInvalid += 1;
        continue;
      }
      if (optedOutSet.has(norm.digits)) {
        skippedOptOut += 1;
        continue;
      }
      const key = `${segment}:${norm.digits}`;
      if (seen.has(key)) continue;
      seen.add(key);

      const e164 = `+${norm.digits}`;
      const phoneMeta = classifyLeadPhone(e164);
      const nameCulture = classifyLeadNameCulture(name);

      const contact: Dh2SegmentedContact = {
        segment,
        phone: norm.digits,
        e164,
        name: name.trim() || (segment === 'LANDLORD_RETENTION_RENEWAL' ? 'Landlord' : 'Tenant'),
        cluster: cluster.trim() || 'DAMAC Hills 2',
        bedrooms: bedrooms.trim() || undefined,
        leaseExpiryDate: leaseExpiryDate.trim() || undefined,
        daysToExpiry: daysUntil(leaseExpiryDate.trim()),
        source,
        optedOut: false,
        isUaePhone: phoneMeta.isUae,
        phoneRegion: phoneMeta.region,
        nameCulture,
      };

      if (segment === 'LANDLORD_RETENTION_RENEWAL') landlords.push(contact);
      else tenants.push(contact);
    }
  };

  ingest(input.ownersRows, 'LANDLORD_RETENTION_RENEWAL', 'DB_Owners');
  ingest(input.propertiesRows, 'TENANT_FOLLOW_UP', 'DB_Properties');
  if (input.henryTenancyRows?.length) {
    ingest(input.henryTenancyRows, 'TENANT_FOLLOW_UP', 'Henry_DH2_Tenancy');
  }

  return { landlords, tenants, skippedInvalid, skippedOptOut };
}

async function fetchAllSheetRows(
  sheets: ReturnType<typeof createAkoyaSheetsClient>,
  spreadsheetId: string,
  tabName: string,
  batchSize = 500
): Promise<string[][]> {
  const allRows: string[][] = [];
  let startRow = 1;

  for (let _iter = 0; _iter < 10_000; _iter++) {
    const endRow = startRow + batchSize - 1;
    const res = await sheets.spreadsheets.values.get({
      spreadsheetId,
      range: `${tabName}!A${startRow}:J${endRow}`,
    });
    const batch = (res.data.values as string[][]) || [];
    if (batch.length === 0) break;
    allRows.push(...batch);
    if (batch.length < batchSize) break;
    startRow += batchSize;
  }

  return allRows;
}

/**
 * Fetch live Akoya-Oxygen-PMS (DB_Owners & DB_Properties) + optional Henry DH2 tenancy rows.
 */
export async function syncDh2PmsAndTenancyContacts(
  spreadsheetId: string = AKOYA_PMS_SHEET_ID,
  optedOutPhones?: Set<string>
): Promise<Dh2SyncSummary> {
  const sheets = createAkoyaSheetsClient(true);
  const [ownersRows, propertiesRows] = await Promise.all([
    fetchAllSheetRows(sheets, spreadsheetId, 'DB_Owners'),
    fetchAllSheetRows(sheets, spreadsheetId, 'DB_Properties'),
  ]);

  const segmented = segmentDh2Rows({
    ownersRows,
    propertiesRows,
    optedOutPhones,
  });

  return { spreadsheetId, ...segmented };
}
