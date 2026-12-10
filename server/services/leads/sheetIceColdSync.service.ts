/**
 * Google Sheet ICE_COLD Lead Sync & Deduplication Service
 * AEGIS V6.0: AEG-042 (<350 lines), AEG-043-P (log masking), AEG-046 (OOP service)
 */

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

export class SheetIceColdSyncService {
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
      const inspected = inspectPhone(row.phone);
      if (!inspected.isValidMobile || inspected.isLandline) {
        summary.invalidOrLandlineQuarantined += 1;
        continue;
      }

      if (existingPhones.has(inspected.canonicalPhone)) {
        summary.duplicatesSkipped += 1;
        continue;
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
