import path from 'path';
import { google } from 'googleapis';
import {
  AKOYA_ARSLAN_SHEET_ID,
  AKOYA_PMS_SHEET_ID,
  KEEP_STATUS_ARSLAN,
  KEEP_STATUS_PMS,
  normalizePhoneList,
} from './marySheetSync.fp.js';

export interface ClusterSyncInput {
  readonly cluster: string;
  readonly vacantUnits: readonly string[];
  readonly municipalityByUnit?: Readonly<Record<string, string>>;
}

export interface ClusterSyncResult {
  readonly ok: boolean;
  readonly cluster: string;
  readonly arslanVacantUpdated: number;
  readonly arslanOccupiedUpdated: number;
  readonly pmsVacantUpdated: number;
  readonly pmsOccupiedUpdated: number;
  readonly ownerMobiles: readonly string[];
}

export class MarySheetSyncService {
  private getSheetsClient() {
    const keyFile = path.resolve(process.cwd(), '../secrets/google/goraha-key.json');
    const auth = new google.auth.GoogleAuth({
      keyFile,
      scopes: ['https://www.googleapis.com/auth/spreadsheets'],
    });
    return google.sheets({ version: 'v4', auth });
  }

  public async syncClusterStatus(input: ClusterSyncInput): Promise<ClusterSyncResult> {
    const sheets = this.getSheetsClient();
    const clusterUpper = input.cluster.trim().toUpperCase();
    const vacantSet = new Set(input.vacantUnits.map((u) => String(u).trim()));
    const muniMap = input.municipalityByUnit || {};

    const s1 = await sheets.spreadsheets.values.get({
      spreadsheetId: AKOYA_ARSLAN_SHEET_ID,
      range: "'Sheet1'!A:S",
    });
    const rows1 = s1.data.values || [];
    const arslanUpdates: { range: string; values: string[][] }[] = [];
    const rawPhones: string[] = [];
    let arslanVacantUpdated = 0;
    let arslanOccupiedUpdated = 0;

    for (let i = 1; i < rows1.length; i++) {
      const proj = String(rows1[i][1] || '').toUpperCase();
      if (!proj.includes(clusterUpper)) continue;
      const unit = String(rows1[i][15] || '').trim();
      if (muniMap[unit]) {
        arslanUpdates.push({ range: `'Sheet1'!S${i + 1}`, values: [[muniMap[unit]]] });
      }
      if (vacantSet.has(unit)) {
        arslanUpdates.push({ range: `'Sheet1'!Q${i + 1}`, values: [['Looks Vacant ']] });
        arslanVacantUpdated++;
        rawPhones.push(String(rows1[i][6] || ''), String(rows1[i][7] || ''), String(rows1[i][4] || ''));
      } else {
        const cur = String(rows1[i][16] || '').trim().toLowerCase();
        if (!KEEP_STATUS_ARSLAN.has(cur)) {
          arslanUpdates.push({ range: `'Sheet1'!Q${i + 1}`, values: [['Occupied by owner']] });
          arslanOccupiedUpdated++;
        }
      }
    }

    if (arslanUpdates.length > 0) {
      await sheets.spreadsheets.values.batchUpdate({
        spreadsheetId: AKOYA_ARSLAN_SHEET_ID,
        requestBody: { valueInputOption: 'USER_ENTERED', data: arslanUpdates },
      });
    }

    const projRes = await sheets.spreadsheets.values.get({
      spreadsheetId: AKOYA_PMS_SHEET_ID,
      range: "'ProjectsInD2'!A:C",
    });
    const codes = new Set(
      (projRes.data.values || [])
        .filter((r) => String(r[0] || '').toUpperCase().includes(clusterUpper))
        .map((r) => String(r[1] || '').trim())
    );

    const doorRes = await sheets.spreadsheets.values.get({
      spreadsheetId: AKOYA_PMS_SHEET_ID,
      range: "'DB_Properties_Door_Numbers'!A:F",
    });
    const doorRows = doorRes.data.values || [];
    const vacantPNums = new Set<string>();
    const otherPNums = new Set<string>();
    const doorUpdates: { range: string; values: string[][] }[] = [];

    for (let i = 1; i < doorRows.length; i++) {
      if (!codes.has(String(doorRows[i][1] || '').trim())) continue;
      const pNum = String(doorRows[i][0] || '').trim();
      const door = String(doorRows[i][4] || '').trim();
      if (muniMap[door]) {
        doorUpdates.push({ range: `'DB_Properties_Door_Numbers'!F${i + 1}`, values: [[muniMap[door]]] });
      }
      if (vacantSet.has(door)) vacantPNums.add(pNum);
      else otherPNums.add(pNum);
    }
    if (doorUpdates.length > 0) {
      await sheets.spreadsheets.values.batchUpdate({
        spreadsheetId: AKOYA_PMS_SHEET_ID,
        requestBody: { valueInputOption: 'USER_ENTERED', data: doorUpdates },
      });
    }

    const propRes = await sheets.spreadsheets.values.get({
      spreadsheetId: AKOYA_PMS_SHEET_ID,
      range: "'DB_Properties'!A:E",
    });
    const propRows = propRes.data.values || [];
    const pmsUpdates: { range: string; values: string[][] }[] = [];
    let pmsVacantUpdated = 0;
    let pmsOccupiedUpdated = 0;

    for (let i = 1; i < propRows.length; i++) {
      const pNum = String(propRows[i][0] || '').trim();
      if (vacantPNums.has(pNum)) {
        pmsUpdates.push({ range: `'DB_Properties'!E${i + 1}`, values: [['2']] });
        pmsVacantUpdated++;
      } else if (otherPNums.has(pNum)) {
        const cur = String(propRows[i][4] || '').trim();
        if (!KEEP_STATUS_PMS.has(cur)) {
          pmsUpdates.push({ range: `'DB_Properties'!E${i + 1}`, values: [['3']] });
          pmsOccupiedUpdated++;
        }
      }
    }
    if (pmsUpdates.length > 0) {
      await sheets.spreadsheets.values.batchUpdate({
        spreadsheetId: AKOYA_PMS_SHEET_ID,
        requestBody: { valueInputOption: 'USER_ENTERED', data: pmsUpdates },
      });
    }

    return {
      ok: true,
      cluster: input.cluster,
      arslanVacantUpdated,
      arslanOccupiedUpdated,
      pmsVacantUpdated,
      pmsOccupiedUpdated,
      ownerMobiles: normalizePhoneList(rawPhones),
    };
  }
}

export const marySheetSyncService = new MarySheetSyncService();
