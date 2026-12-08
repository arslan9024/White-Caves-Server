/**
 * googleContactsSync.service.ts — OOP Service (AEG-046, AEG-042 < 350 lines)
 *
 * Idempotent Google People API ingestion for `goraha bot` (2021–2026)
 * with incremental `syncToken` persistence and E.164 deduplication.
 */

import { google, people_v1 } from 'googleapis';
import { prisma } from '../../db/prisma.js';
import {
  normalizeGooglePerson,
  type GooglePersonPayload,
  type LeadRole,
} from './contactNormalizer.fp.js';

const SYNC_PROVIDER = 'GOOGLE_CONTACTS_GORAHA_BOT';
const PERSON_FIELDS =
  'names,phoneNumbers,emailAddresses,biographies,memberships,metadata,organizations';

export interface GoogleContactsSyncResult {
  fetched: number;
  upserted: number;
  skipped: number;
  nextSyncToken: string | null;
  incremental: boolean;
}

export class GoogleContactsSyncService {
  private peopleClient: people_v1.People | null = null;

  private getClient(): people_v1.People {
    if (this.peopleClient) return this.peopleClient;

    const clientId = process.env.GOOGLE_CLIENT_ID;
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
    const refreshToken = process.env.GOOGLE_CONTACTS_REFRESH_TOKEN;

    if (!clientId || !clientSecret || !refreshToken) {
      throw new Error(
        'Missing Google People API OAuth credentials in environment.'
      );
    }

    const oauth2Client = new google.auth.OAuth2(clientId, clientSecret);
    oauth2Client.setCredentials({ refresh_token: refreshToken });

    this.peopleClient = google.people({ version: 'v1', auth: oauth2Client });
    return this.peopleClient;
  }

  /**
   * Run incremental (or full initial) sync from Google People API.
   */
  public async syncGorahaBotContacts(): Promise<GoogleContactsSyncResult> {
    const client = this.getClient();
    const state = await prisma.syncState.findUnique({
      where: { provider: SYNC_PROVIDER },
    });

    let pageToken: string | undefined;
    let nextSyncToken: string | null = null;
    let fetched = 0;
    let upserted = 0;
    let skipped = 0;
    const incremental = Boolean(state?.syncToken);

    do {
      const res = await client.people.connections.list({
        resourceName: 'people/me',
        personFields: PERSON_FIELDS,
        pageSize: 1000,
        pageToken,
        syncToken: !pageToken && state?.syncToken ? state.syncToken : undefined,
        requestSyncToken: true,
      });

      const connections = (res.data.connections ?? []) as GooglePersonPayload[];
      fetched += connections.length;

      for (const person of connections) {
        const didUpsert = await this.upsertNormalizedPerson(person);
        if (didUpsert) upserted += 1;
        else skipped += 1;
      }

      pageToken = res.data.nextPageToken ?? undefined;
      if (res.data.nextSyncToken) {
        nextSyncToken = res.data.nextSyncToken;
      }
    } while (pageToken);

    if (nextSyncToken) {
      await prisma.syncState.upsert({
        where: { provider: SYNC_PROVIDER },
        create: {
          provider: SYNC_PROVIDER,
          syncToken: nextSyncToken,
          lastSyncedAt: new Date(),
        },
        update: {
          syncToken: nextSyncToken,
          lastSyncedAt: new Date(),
        },
      });
    }

    return { fetched, upserted, skipped, nextSyncToken, incremental };
  }

  private async upsertNormalizedPerson(
    person: GooglePersonPayload
  ): Promise<boolean> {
    const normalized = normalizeGooglePerson(person);
    if (!normalized) return false;

    const existing = await prisma.lead.findFirst({
      where: {
        OR: [
          { googleResourceName: normalized.googleResourceName },
          ...(normalized.phoneE164 ? [{ phone: normalized.phoneE164 }] : []),
        ],
      },
      select: { id: true, roles: true, campaignTrack: true },
    });

    const mergedRoles = Array.from(
      new Set<LeadRole>([
        ...((existing?.roles as LeadRole[] | undefined) ?? []),
        ...normalized.roles,
      ])
    );

    if (existing) {
      await prisma.lead.update({
        where: { id: existing.id },
        data: {
          googleResourceName: normalized.googleResourceName,
          phone: normalized.phoneE164 ?? undefined,
          email: normalized.email ?? undefined,
          roles: mergedRoles,
          legacyYear: normalized.legacyYear ?? undefined,
          isPastClient: normalized.isPastClient,
          community: normalized.community ?? undefined,
          campaignTrack:
            existing.campaignTrack ?? normalized.campaignTrack ?? undefined,
        },
      });
      return true;
    }

    await prisma.lead.create({
      data: {
        name: normalized.name,
        phone: normalized.phoneE164,
        tenantPhone: normalized.phoneE164,
        email: normalized.email,
        source: normalized.source,
        googleResourceName: normalized.googleResourceName,
        roles: mergedRoles,
        legacyYear: normalized.legacyYear,
        isPastClient: normalized.isPastClient,
        community: normalized.community,
        notes: normalized.notes,
        scoreTier: normalized.scoreTier,
        campaignTrack: normalized.campaignTrack,
      },
    });
    return true;
  }
}
