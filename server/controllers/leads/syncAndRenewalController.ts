import type { Request, Response } from 'express';
import { GoogleContactsSyncService } from '../../services/sync/googleContactsSync.service.js';
import { SheetsTwoWaySyncService } from '../../services/sync/sheetsTwoWaySync.service.js';
import { Dh2RenewalEngineService } from '../../services/tenancy/dh2RenewalEngine.service.js';

/**
 * AEG-043-P: Mask any embedded phone numbers in outreach preview strings.
 */
function maskPreviewPii(text: string): string {
  return text.replace(/(\+?\d{3,4})[\d\s-]{4,}(\d{2,4})/g, '$1****$2');
}

export async function syncGoogleContacts(_req: Request, res: Response): Promise<void> {
  res.setHeader('X-Data-Classification', 'CONFIDENTIAL');
  const service = new GoogleContactsSyncService();
  const result = await service.syncGorahaBotContacts();
  res.status(200).json({ success: true, data: result });
}

export async function syncSheets(req: Request, res: Response): Promise<void> {
  res.setHeader('X-Data-Classification', 'INTERNAL');
  const spreadsheetId =
    (typeof req.body?.spreadsheetId === 'string' && req.body.spreadsheetId.trim()) ||
    process.env.GOOGLE_LEADS_SHEET_ID ||
    '';

  if (!spreadsheetId) {
    res.status(400).json({
      success: false,
      error: 'spreadsheetId is required (in body or GOOGLE_LEADS_SHEET_ID env)',
    });
    return;
  }

  const range =
    typeof req.body?.range === 'string' && req.body.range.trim()
      ? req.body.range.trim()
      : undefined;

  const service = new SheetsTwoWaySyncService();
  const summary = await service.reconcileSheet(spreadsheetId, range);
  res.status(200).json({ success: true, data: summary });
}

export async function getDh2Renewals(_req: Request, res: Response): Promise<void> {
  res.setHeader('X-Data-Classification', 'CONFIDENTIAL');
  const service = new Dh2RenewalEngineService();
  const actions = await service.evaluateDh2Renewals();
  const masked = actions.map((action) => ({
    ...action,
    outreachPreview: maskPreviewPii(action.outreachPreview),
  }));
  res.status(200).json({ success: true, count: masked.length, data: masked });
}
