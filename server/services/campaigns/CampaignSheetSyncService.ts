import ExcelJS from 'exceljs';
import { google } from 'googleapis';
import { GOOGLE_SHEETS_SCOPES } from '../google/googleSheets.constants.js';
import { prisma } from '../../database.js';
import {
  EMAIL_CAMPAIGN_HEADERS,
  IMRAN_LEAD_HEADERS,
  PART_1_HEADERS,
  toEmailCampaignRow,
  toImranLeadRow,
  toPart1Row,
  type CampaignLeadRecord,
} from './campaignTransformers.fp.js';

export type SyncableStream = 'EMAIL_CAMPAIGN' | 'PART_1' | 'PART_6_IMRAN';

export const STREAM_TAB_MAP: Record<SyncableStream, string> = {
  EMAIL_CAMPAIGN: 'Email_Campaign_Results',
  PART_1: 'Part_1',
  PART_6_IMRAN: 'Part_6_Imran_Leads',
};

export interface GroupedCampaignLeads {
  EMAIL_CAMPAIGN: CampaignLeadRecord[];
  PART_1: CampaignLeadRecord[];
  PART_6_IMRAN: CampaignLeadRecord[];
}

export interface SheetSyncResult {
  synced: boolean;
  reason?: string;
  spreadsheetId?: string;
  tabs: Record<SyncableStream, number>;
}

/**
 * Stateful OOP service for querying campaign leads by stream,
 * syncing to Google Sheets, and generating multi-tab Excel workbooks.
 */
export class CampaignSheetSyncService {
  private readonly spreadsheetId: string | undefined;

  constructor(spreadsheetId?: string) {
    this.spreadsheetId = spreadsheetId ?? process.env.CAMPAIGN_GOOGLE_SHEET_ID;
  }

  async getGroupedLeads(): Promise<GroupedCampaignLeads> {
    const leads = await prisma.lead.findMany({
      where: {
        campaignStream: {
          in: ['EMAIL_CAMPAIGN', 'PART_1', 'PART_6_IMRAN'],
        },
      },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        status: true,
        source: true,
        budget: true,
        budgetCurrency: true,
        campaignStream: true,
        campaignBatchName: true,
        referredBy: true,
        emailDeliveryStatus: true,
        lastCampaignTouchAt: true,
        createdAt: true,
      },
    });

    const grouped: GroupedCampaignLeads = {
      EMAIL_CAMPAIGN: [],
      PART_1: [],
      PART_6_IMRAN: [],
    };

    for (const lead of leads) {
      const stream = lead.campaignStream as SyncableStream;
      if (grouped[stream]) {
        grouped[stream].push(lead);
      }
    }

    return grouped;
  }

  async syncToGoogleSheets(): Promise<SheetSyncResult> {
    const grouped = await this.getGroupedLeads();
    const counts: Record<SyncableStream, number> = {
      EMAIL_CAMPAIGN: grouped.EMAIL_CAMPAIGN.length,
      PART_1: grouped.PART_1.length,
      PART_6_IMRAN: grouped.PART_6_IMRAN.length,
    };

    if (!this.spreadsheetId) {
      return {
        synced: false,
        reason: 'CAMPAIGN_GOOGLE_SHEET_ID is not configured',
        tabs: counts,
      };
    }

    const auth = new google.auth.GoogleAuth({
      scopes: [...GOOGLE_SHEETS_SCOPES],
    });
    const sheets = google.sheets({ version: 'v4', auth });

    const tabPayloads: Array<{ tab: string; rows: (string | number)[][] }> = [
      {
        tab: STREAM_TAB_MAP.EMAIL_CAMPAIGN,
        rows: [[...EMAIL_CAMPAIGN_HEADERS], ...grouped.EMAIL_CAMPAIGN.map(toEmailCampaignRow)],
      },
      {
        tab: STREAM_TAB_MAP.PART_1,
        rows: [[...PART_1_HEADERS], ...grouped.PART_1.map(toPart1Row)],
      },
      {
        tab: STREAM_TAB_MAP.PART_6_IMRAN,
        rows: [[...IMRAN_LEAD_HEADERS], ...grouped.PART_6_IMRAN.map(toImranLeadRow)],
      },
    ];

    for (const payload of tabPayloads) {
      await sheets.spreadsheets.values.update({
        spreadsheetId: this.spreadsheetId,
        range: `${payload.tab}!A1`,
        valueInputOption: 'USER_ENTERED',
        requestBody: { values: payload.rows },
      });
    }

    return {
      synced: true,
      spreadsheetId: this.spreadsheetId,
      tabs: counts,
    };
  }

  async buildWorkbookBuffer(): Promise<Buffer> {
    const grouped = await this.getGroupedLeads();
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'White Caves CRM';
    workbook.created = new Date();

    const emailSheet = workbook.addWorksheet(STREAM_TAB_MAP.EMAIL_CAMPAIGN);
    emailSheet.addRow([...EMAIL_CAMPAIGN_HEADERS]);
    for (const lead of grouped.EMAIL_CAMPAIGN) {
      emailSheet.addRow(toEmailCampaignRow(lead));
    }

    const part1Sheet = workbook.addWorksheet(STREAM_TAB_MAP.PART_1);
    part1Sheet.addRow([...PART_1_HEADERS]);
    for (const lead of grouped.PART_1) {
      part1Sheet.addRow(toPart1Row(lead));
    }

    const imranSheet = workbook.addWorksheet(STREAM_TAB_MAP.PART_6_IMRAN);
    imranSheet.addRow([...IMRAN_LEAD_HEADERS]);
    for (const lead of grouped.PART_6_IMRAN) {
      imranSheet.addRow(toImranLeadRow(lead));
    }

    const arrayBuffer = await workbook.xlsx.writeBuffer();
    return Buffer.from(arrayBuffer);
  }
}
