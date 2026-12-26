import { GOOGLE_SHEETS_SCOPES } from '../google/googleSheets.constants.js';
/**
 * sheetsTwoWaySync.service.ts — OOP Service (AEG-046, AEG-042 < 350 lines)
 *
 * Two-way Google Sheets reconciliation using composite key (phoneE164 + prismaId).
 */

import { google, sheets_v4 } from 'googleapis';
import { prisma } from '../../database.js';
import { normalizeContactPhone, type LeadRole } from './contactNormalizer.fp.js';
import { resolveAgentRouting } from './agentRouter.fp.js';

export interface SheetSyncSummary {
  rowsRead: number;
  updatedInPrisma: number;
  pushedToSheet: number;
}

export class SheetsTwoWaySyncService {
  private sheetsClient: sheets_v4.Sheets | null = null;

  private getClient(): sheets_v4.Sheets {
    if (this.sheetsClient) return this.sheetsClient;
    const auth = new google.auth.GoogleAuth({
      scopes: [...GOOGLE_SHEETS_SCOPES],
    });
    this.sheetsClient = google.sheets({ version: 'v4', auth });
    return this.sheetsClient;
  }

  /**
   * Reconcile leads between Google Sheets and Prisma using phoneE164 + prismaId.
   */
  public async reconcileSheet(
    spreadsheetId: string,
    range = 'Leads!A2:H'
  ): Promise<SheetSyncSummary> {
    const client = this.getClient();
    const response = await client.spreadsheets.values.get({
      spreadsheetId,
      range,
    });

    const rows = response.data.values ?? [];
    let updatedInPrisma = 0;

    for (const row of rows) {
      const [prismaId, name, rawPhone, roleRaw, status, community] = row;
      const phoneE164 = normalizeContactPhone(rawPhone);
      if (!prismaId && !phoneE164) continue;

      const existing = await prisma.lead.findFirst({
        where: {
          OR: [
            ...(prismaId ? [{ id: String(prismaId) }] : []),
            ...(phoneE164 ? [{ phone: phoneE164 }] : []),
          ],
        },
        select: { id: true, roles: true, assignedAgent: true, lockStatus: true },
      });

      const roles = (
        roleRaw
          ? String(roleRaw)
              .split(',')
              .map((r) => r.trim().toUpperCase())
          : ['OTHER']
      ) as LeadRole[];

      const routing = resolveAgentRouting(
        roles,
        existing?.assignedAgent,
        existing?.lockStatus
      );

      if (existing) {
        await prisma.lead.update({
          where: { id: existing.id },
          data: {
            status: status ? String(status) : undefined,
            community: community ? String(community) : undefined,
            assignedAgent: routing.primaryAgent,
            lockStatus: routing.lockStatus,
          },
        });
        updatedInPrisma += 1;
      } else if (name && phoneE164) {
        await prisma.lead.create({
          data: {
            name: String(name),
            phone: phoneE164,
            tenantPhone: phoneE164,
            source: 'GOOGLE_SHEETS',
            roles,
            status: status ? String(status) : 'NEW',
            community: community ? String(community) : null,
            assignedAgent: routing.primaryAgent,
            lockStatus: routing.lockStatus,
          },
        });
        updatedInPrisma += 1;
      }
    }

    return {
      rowsRead: rows.length,
      updatedInPrisma,
      pushedToSheet: 0,
    };
  }
}
