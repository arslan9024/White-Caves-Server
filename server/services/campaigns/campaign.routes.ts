import { Router, type Request, type Response } from 'express';
import { CampaignStream } from '@prisma/client';
import { prisma } from '../../database.js';
import { CampaignSheetSyncService } from './CampaignSheetSyncService.js';
import { normalizePhone } from './campaignTransformers.fp.js';

const router = Router();
const syncService = new CampaignSheetSyncService();

const VALID_STREAMS = new Set<string>(Object.values(CampaignStream));

interface ImportLeadRow {
  name?: string;
  email?: string;
  phone?: string;
  source?: string;
  budget?: number | string;
  budgetCurrency?: string;
  campaignBatchName?: string;
  referredBy?: string;
  emailDeliveryStatus?: string;
  notes?: string;
}

/**
 * GET /api/campaigns/leads?stream=EMAIL_CAMPAIGN|PART_1|PART_6_IMRAN
 */
router.get('/leads', async (req: Request, res: Response) => {
  try {
    const streamParam = typeof req.query.stream === 'string' ? req.query.stream.trim() : undefined;
    if (streamParam && !VALID_STREAMS.has(streamParam)) {
      res.status(400).json({ error: `Invalid campaignStream: ${streamParam}` });
      return;
    }

    const leads = await prisma.lead.findMany({
      where: streamParam ? { campaignStream: streamParam as CampaignStream } : undefined,
      orderBy: { createdAt: 'desc' },
      take: 500,
    });

    res.json({ count: leads.length, stream: streamParam ?? 'ALL', leads });
  } catch (err: any) {
    res.status(500).json({ error: (err as Error).message });
  }
});

/**
 * POST /api/campaigns/leads/import
 * Bulk-imports CSV/sheet rows into a target campaignStream.
 * Auto-tags referredBy: "IMRAN" when imported into PART_6_IMRAN.
 */
router.post('/leads/import', async (req: Request, res: Response) => {
  try {
    const { stream = 'PART_1', batchName, rows } = req.body as {
      stream?: string;
      batchName?: string;
      rows?: ImportLeadRow[];
    };

    if (!VALID_STREAMS.has(stream)) {
      res.status(400).json({ error: `Invalid campaignStream: ${stream}` });
      return;
    }
    if (!Array.isArray(rows) || rows.length === 0) {
      res.status(400).json({ error: 'rows must be a non-empty array' });
      return;
    }

    const targetStream = stream as CampaignStream;
    const data = rows
      .filter((r: any) => r && (r.name || r.email || r.phone))
      .map((r: any) => ({
        name: (r.name || r.email || r.phone || 'Unnamed Lead').trim(),
        email: r.email?.trim() || null,
        phone: normalizePhone(r.phone) || null,
        source: r.source?.trim() || targetStream.toLowerCase(),
        budget: r.budget !== undefined && r.budget !== '' ? Number(r.budget) || null : null,
        budgetCurrency: r.budgetCurrency?.trim() || 'AED',
        campaignStream: targetStream,
        campaignBatchName: r.campaignBatchName?.trim() || batchName?.trim() || null,
        referredBy: targetStream === 'PART_6_IMRAN' ? (r.referredBy?.trim() || 'IMRAN') : (r.referredBy?.trim() || null),
        emailDeliveryStatus: r.emailDeliveryStatus?.trim() || null,
        lastCampaignTouchAt: new Date(),
        notes: r.notes?.trim() || null,
      }));

    if (data.length === 0) {
      res.status(400).json({ error: 'No valid lead rows found to import' });
      return;
    }

    const result = await prisma.lead.createMany({ data });
    res.status(201).json({
      imported: result.count,
      stream: targetStream,
      batchName: batchName ?? null,
    });
  } catch (err: any) {
    res.status(500).json({ error: (err as Error).message });
  }
});

/**
 * POST /api/campaigns/sync-sheets
 */
router.post('/sync-sheets', async (_req: Request, res: Response) => {
  try {
    const result = await syncService.syncToGoogleSheets();
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: (err as Error).message });
  }
});

/**
 * GET /api/campaigns/export-workbook
 */
router.get('/export-workbook', async (_req: Request, res: Response) => {
  try {
    const buffer = await syncService.buildWorkbookBuffer();
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader('Content-Disposition', 'attachment; filename="white-caves-campaigns.xlsx"');
    res.send(buffer);
  } catch (err: any) {
    res.status(500).json({ error: (err as Error).message });
  }
});

export default router;
