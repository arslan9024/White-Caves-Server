import { GOOGLE_SHEETS_SCOPES } from '../google/googleSheets.constants.js';
/**
 * campaignResultsSheetSync.ts
 * White Caves Real Estate LLC — Google Sheets Real-Time Sync & Daily Summary for WhatsApp Campaigns
 * Compliant with AEG-042 (< 350 lines).
 */

import fs from 'node:fs';
import path from 'node:path';
import { google, type sheets_v4 } from 'googleapis';
import { createLogger } from '../../utils/logger.js';
import { DEFAULT_AKOYA_SHEET_ID } from '../whatsapp/dh2AkoyaSheetIngestor.js';

const log = createLogger('CampaignResultsSheetSync');

interface RawKey {
  type: string;
  client_email: string;
  private_key: string;
}

let cachedSheetsClient: sheets_v4.Sheets | null = null;

function getSheetsClient(): sheets_v4.Sheets | null {
  if (cachedSheetsClient) return cachedSheetsClient;
  try {
    const candidates = [
      path.resolve(process.cwd(), '../secrets/goraha-key.json'),
      path.resolve(process.cwd(), 'secrets/goraha-key.json'),
      path.resolve(process.cwd(), '../secrets/poweragent-key.json'),
      path.resolve(process.cwd(), 'secrets/poweragent-key.json'),
    ];
    let key: RawKey | null = null;
    for (const p of candidates) {
      if (fs.existsSync(p)) {
        const parsed = JSON.parse(fs.readFileSync(p, 'utf8')) as RawKey;
        if (parsed.type === 'service_account' && parsed.client_email && parsed.private_key) {
          key = parsed;
          break;
        }
      }
    }
    if (!key) {
      const b64 = process.env.GOOGLE_ACCOUNT_GORAHA_KEYS_BASE64;
      if (b64) {
        key = JSON.parse(Buffer.from(b64.trim(), 'base64').toString('utf8')) as RawKey;
      }
    }
    if (!key) {
      log.warn('Google Service Account key not found; skipping Google Sheets live sync.');
      return null;
    }

    const auth = new google.auth.GoogleAuth({
      credentials: key,
      scopes: [...GOOGLE_SHEETS_SCOPES],
    });
    cachedSheetsClient = google.sheets({ version: 'v4', auth });
    return cachedSheetsClient;
  } catch (err: any) {
    log.error('Failed initializing Google Sheets client', err);
    return null;
  }
}

export interface OutboundLogPayload {
  timestamp?: string;
  assignedSim: string;
  recipientMobile: string;
  contactName?: string;
  cluster?: string;
  step?: string;
  status: string;
  info?: string;
}

/**
 * Appends a single outbound delivery event row to the Live_Outbound_Log tab.
 */
export async function appendCampaignOutboundRow(payload: OutboundLogPayload): Promise<void> {
  const client = getSheetsClient();
  if (!client) return;

  const nowGst = new Date().toLocaleString('en-US', { timeZone: 'Asia/Dubai' });
  const row = [
    payload.timestamp || nowGst,
    `'${payload.assignedSim}`,
    `'${payload.recipientMobile}`,
    payload.contactName || 'Valued Landlord',
    payload.cluster || 'DAMAC Hills 2',
    payload.step || 'Step 1 (Discovery)',
    payload.status.toUpperCase(),
    payload.info || 'N/A',
  ];

  try {
    await client.spreadsheets.values.append({
      spreadsheetId: DEFAULT_AKOYA_SHEET_ID,
      range: 'Live_Outbound_Log!A:H',
      valueInputOption: 'USER_ENTERED',
      requestBody: {
        values: [row],
      },
    });
  } catch (err: any) {
    log.warn(`Google Sheet append failed for ${payload.recipientMobile}:`, err instanceof Error ? err.message : String(err));
  }
}

export interface DailySummaryPayload {
  dateGst?: string;
  totalOutbound: number;
  deliveredSent: number;
  failedBlocked: number;
  activeSimsUsed: string;
  landlordReplies?: number;
  qualifiedLeads?: number;
}

/**
 * Appends a daily end-of-day summary row to Daily_Summary tab.
 */
export async function appendDailyCampaignSummaryRow(summary: DailySummaryPayload): Promise<void> {
  const client = getSheetsClient();
  if (!client) return;

  const dateGst = summary.dateGst || new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dubai' });
  const row = [
    dateGst,
    summary.totalOutbound,
    summary.deliveredSent,
    summary.failedBlocked,
    `'${summary.activeSimsUsed}`,
    summary.landlordReplies || 0,
    summary.qualifiedLeads || 0,
  ];

  try {
    await client.spreadsheets.values.append({
      spreadsheetId: DEFAULT_AKOYA_SHEET_ID,
      range: 'Daily_Summary!A:G',
      valueInputOption: 'USER_ENTERED',
      requestBody: {
        values: [row],
      },
    });
    log.info(`Appended Daily Summary for ${dateGst} to Google Sheets`);
  } catch (err: any) {
    log.error('Failed appending Daily Summary to Google Sheet', err);
  }
}

/**
 * Upserts today's row in Daily_Summary!A:G (updates in-place if dateGst already exists, else appends).
 */
export async function upsertDailyCampaignSummaryRow(summary: DailySummaryPayload): Promise<boolean> {
  const client = getSheetsClient();
  if (!client) return false;

  const dateGst = summary.dateGst || new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dubai' });
  const row = [
    dateGst,
    summary.totalOutbound,
    summary.deliveredSent,
    summary.failedBlocked,
    `'${summary.activeSimsUsed}`,
    summary.landlordReplies || 0,
    summary.qualifiedLeads || 0,
  ];

  try {
    const existing = await client.spreadsheets.values.get({
      spreadsheetId: DEFAULT_AKOYA_SHEET_ID,
      range: 'Daily_Summary!A1:A200',
    });
    const rows = existing.data.values || [];
    const matchIdx = rows.findIndex((r: any) => String(r[0] || '').trim() === dateGst);

    if (matchIdx >= 0) {
      const sheetRowNum = matchIdx + 1;
      await client.spreadsheets.values.update({
        spreadsheetId: DEFAULT_AKOYA_SHEET_ID,
        range: `Daily_Summary!A${sheetRowNum}:G${sheetRowNum}`,
        valueInputOption: 'USER_ENTERED',
        requestBody: { values: [row] },
      });
    } else {
      await client.spreadsheets.values.append({
        spreadsheetId: DEFAULT_AKOYA_SHEET_ID,
        range: 'Daily_Summary!A:G',
        valueInputOption: 'USER_ENTERED',
        requestBody: { values: [row] },
      });
    }
    return true;
  } catch (err: any) {
    log.warn(`Google Sheet Daily_Summary upsert failed for ${dateGst}:`, err instanceof Error ? err.message : String(err));
    return false;
  }
}
