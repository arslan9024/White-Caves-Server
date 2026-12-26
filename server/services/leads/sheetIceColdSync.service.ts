import { GOOGLE_SHEETS_READONLY_SCOPES } from '../google/googleSheets.constants.js';
/**
 * Google Sheet ICE_COLD Lead Sync & Deduplication Service
 * AEGIS V6.0: AEG-042 (<350 lines), AEG-043-P (log masking), AEG-046 (OOP service)
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { google } from 'googleapis';
import { db as prisma } from '../../db';
import { inspectPhone } from '../ai/phoneNormalizer.fp';

export interface SheetLeadRow {
  name?: string;
  phone: string;
  cluster?: string;
  unitType?: string;
  sheetName?: string;
  sheetRowNumber?: number;
  campaignBatchName?: string;
}

export interface SheetSyncSummary {
  sheetRowsScanned: number;
  newIceColdInserted: number;
  duplicatesSkipped: number;
  invalidOrLandlineQuarantined: number;
  dryRun: boolean;
}

const CHUNK_SIZE = 250;

function computeRowHash(row: SheetLeadRow): string {
  const payload = `${row.phone}|${row.name ?? ''}|${row.cluster ?? ''}|${row.sheetName ?? ''}|${row.sheetRowNumber ?? ''}`;
  return crypto.createHash('sha256').update(payload).digest('hex');
}

export class SheetIceColdSyncService {
  private lastCursorRow = 0;
  private readonly seenHashes = new Set<string>();

  /**
   * Fetches rows from configured Google Sheet (if available) and syncs them.
   */
  async syncFromGoogleSheet(options: { dryRun?: boolean; spreadsheetId?: string } = {}): Promise<SheetSyncSummary> {
    const dryRun = options.dryRun ?? true;
    const sheetId =
      options.spreadsheetId ||
      process.env.LINDA_GOOGLE_SHEET_ID ||
      process.env.CAMPAIGN_GOOGLE_SHEET_ID ||
      '';

    if (!sheetId) {
      return {
        sheetRowsScanned: 0,
        newIceColdInserted: 0,
        duplicatesSkipped: 0,
        invalidOrLandlineQuarantined: 0,
        dryRun,
      };
    }

    const rows = await this.fetchGoogleSheetRows(sheetId);
    return this.syncRows(rows, { dryRun });
  }

  private async fetchGoogleSheetRows(spreadsheetId: string): Promise<SheetLeadRow[]> {
    try {
      const keyFile =
        process.env.GOOGLE_APPLICATION_CREDENTIALS ||
        path.resolve(process.cwd(), '..', 'secrets', 'google-sheets-service-account.json');
      const auth = new google.auth.GoogleAuth({
        ...(fs.existsSync(keyFile) ? { keyFile } : {}),
        scopes: [...GOOGLE_SHEETS_READONLY_SCOPES],
      });
      const sheets = google.sheets({ version: 'v4', auth });
      const range = process.env.LINDA_GOOGLE_SHEET_RANGE || 'A2:E5000';
      const res = await sheets.spreadsheets.values.get({ spreadsheetId, range });
      const values = res.data.values ?? [];
      return values
        .map((cols, idx): SheetLeadRow | null => {
          const phone = String(cols[1] ?? cols[0] ?? '').trim();
          if (!phone) return null;
          return {
            name: String(cols[0] ?? '').trim() || undefined,
            phone,
            cluster: String(cols[2] ?? '').trim() || undefined,
            unitType: String(cols[3] ?? '').trim() || undefined,
            sheetName: range.split('!')[0] || 'Sheet1',
            sheetRowNumber: idx + 2,
          };
        })
        .filter((r): r is SheetLeadRow => r !== null);
    } catch (err) {
      console.warn('[SheetIceColdSync] Google Sheets fetch skipped:', err instanceof Error ? err.message : String(err));
      return [];
    }
  }
  /**
   * Syncs unique ICE_COLD leads from sheet rows into Prisma Lead.
   * Deduplicates against existing phone/tenantPhone and enforces 250-row chunks.
   */
  async syncRows(
    rows: readonly SheetLeadRow[],
    options: { dryRun?: boolean } = {},
  ): Promise<SheetSyncSummary> {
    const dryRun = options.dryRun ?? true;
    const summary: SheetSyncSummary = {
      sheetRowsScanned: rows.length,
      newIceColdInserted: 0,
      duplicatesSkipped: 0,
      invalidOrLandlineQuarantined: 0,
      dryRun,
    };

    const existingLeads = await prisma.lead.findMany({
      select: { phone: true, tenantPhone: true },
    });

    const existingPhones = new Set<string>();
    for (const lead of existingLeads) {
      const p1 = inspectPhone(lead.tenantPhone).canonicalPhone;
      const p2 = inspectPhone(lead.phone).canonicalPhone;
      if (p1) existingPhones.add(p1);
      if (p2) existingPhones.add(p2);
    }

    const toInsert: Array<{
      name: string;
      phone: string;
      tenantPhone: string;
      source: string;
      status: string;
      scoreTier: string;
      score: number;
      community: string | null;
      campaignBatchName: string | null;
      scoreBreakdown: Record<string, unknown>;
    }> = [];

    for (const row of rows) {
      if (typeof row.sheetRowNumber === 'number' && row.sheetRowNumber <= this.lastCursorRow) {
        summary.duplicatesSkipped += 1;
        continue;
      }

      const rowHash = computeRowHash(row);
      if (this.seenHashes.has(rowHash)) {
        summary.duplicatesSkipped += 1;
        continue;
      }

      const inspected = inspectPhone(row.phone);
      if (!inspected.isValidMobile || inspected.isLandline) {
        summary.invalidOrLandlineQuarantined += 1;
        continue;
      }

      if (existingPhones.has(inspected.canonicalPhone)) {
        summary.duplicatesSkipped += 1;
        continue;
      }

      this.seenHashes.add(rowHash);
      if (typeof row.sheetRowNumber === 'number' && row.sheetRowNumber > this.lastCursorRow) {
        this.lastCursorRow = row.sheetRowNumber;
      }

      existingPhones.add(inspected.canonicalPhone);
      toInsert.push({
        name: (row.name || 'Unknown Lead').trim(),
        phone: inspected.canonicalPhone,
        tenantPhone: inspected.canonicalPhone,
        source: 'GOOGLE_SHEET',
        status: 'new',
        scoreTier: 'ICE_COLD',
        score: 10,
        community: row.cluster ?? null,
        campaignBatchName: row.campaignBatchName ?? null,
        scoreBreakdown: {
          temperature: 'ICE_COLD',
          rowHash,
          sheetName: row.sheetName ?? 'DEFAULT_SHEET',
          sheetRowNumber: row.sheetRowNumber ?? null,
          lastSyncedAt: new Date().toISOString(),
        },
      });
    }

    if (!dryRun && toInsert.length > 0) {
      for (let i = 0; i < toInsert.length; i += CHUNK_SIZE) {
        const chunk = toInsert.slice(i, i + CHUNK_SIZE);
        await prisma.$transaction(
          chunk.map((data) =>
            prisma.lead.create({
              data: {
                ...data,
                scoreBreakdown: data.scoreBreakdown as object,
              },
            }),
          ),
        );
      }
    }

    summary.newIceColdInserted = toInsert.length;
    return summary;
  }
}

export const sheetIceColdSyncService = new SheetIceColdSyncService();
