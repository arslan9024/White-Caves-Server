import type { PrismaClient } from '@prisma/client';
import { prisma as defaultPrisma } from '../../database.js';

export interface RawGoogleContact {
  resourceName?: string;
  names?: Array<{ givenName?: string; familyName?: string; displayName?: string }>;
  phoneNumbers?: Array<{ value?: string; type?: string }>;
  emailAddresses?: Array<{ value?: string }>;
  organizations?: Array<{ name?: string; title?: string }>;
}

export interface SyncResult {
  totalScanned: number;
  matchedAgentD2: number;
  upsertedCount: number;
  errors: string[];
}

export class GoogleContactsD2SyncService {
  private prisma: PrismaClient;

  constructor(prismaClient?: PrismaClient) {
    this.prisma = prismaClient ?? defaultPrisma;
  }

  /**
   * Normalizes phone string to E.164 standard (e.g. +971505760056)
   */
  public normalizeE164(rawPhone: string): string {
    if (!rawPhone) return '';
    let cleaned = rawPhone.replace(/[^\d+]/g, '');
    if (cleaned.startsWith('00')) cleaned = '+' + cleaned.slice(2);
    if (cleaned.startsWith('05') && cleaned.length === 10) cleaned = '+971' + cleaned.slice(1);
    if (!cleaned.startsWith('+') && cleaned.length >= 9) {
      if (cleaned.startsWith('971')) cleaned = '+' + cleaned;
      else if (cleaned.startsWith('5')) cleaned = '+971' + cleaned;
      else cleaned = '+' + cleaned;
    }
    return cleaned;
  }

  /**
   * Checks if contact has 'agent D2' tag in givenName or familyName
   */
  public isAgentD2(contact: RawGoogleContact): boolean {
    const names = contact.names || [];
    for (const n of names) {
      const first = (n.givenName || '').toLowerCase();
      const last = (n.familyName || '').toLowerCase();
      const display = (n.displayName || '').toLowerCase();
      if (/agent\s*d2/i.test(first) || /agent\s*d2/i.test(last) || /agent\s*d2/i.test(display)) {
        return true;
      }
    }
    return false;
  }

  /**
   * Synchronizes contacts into PartnerAgent collection
   */
  public async syncContacts(contactsList: RawGoogleContact[]): Promise<SyncResult> {
    const result: SyncResult = {
      totalScanned: contactsList.length,
      matchedAgentD2: 0,
      upsertedCount: 0,
      errors: [],
    };

    for (const c of contactsList) {
      if (!this.isAgentD2(c)) continue;
      result.matchedAgentD2++;

      const phoneEntry = (c.phoneNumbers || []).find((p: any) => p.value);
      if (!phoneEntry || !phoneEntry.value) {
        result.errors.push(`Missing phone for ${c.names?.[0]?.displayName || 'unnamed'}`);
        continue;
      }

      const phoneE164 = this.normalizeE164(phoneEntry.value);
      if (!phoneE164 || phoneE164.length < 8) {
        result.errors.push(`Invalid phone format: ${phoneEntry.value}`);
        continue;
      }

      const nameObj = c.names?.[0];
      const fullName =
        nameObj?.displayName ||
        `${nameObj?.givenName || ''} ${nameObj?.familyName || ''}`.trim() ||
        'Agent D2 Partner';

      const email = c.emailAddresses?.[0]?.value || null;
      const brokerageName = c.organizations?.[0]?.name || 'Co-Broke Partner';

      try {
        await this.prisma.partnerAgent.upsert({
          where: { phoneE164 },
          create: {
            fullName,
            phoneE164,
            email,
            brokerageName,
            sourceTag: 'AGENT_D2',
            communityFocus: 'DAMAC Hills 2',
            googleContactResourceName: c.resourceName || null,
            defaultCommissionSplit: 0.5,
            active: true,
          },
          update: {
            fullName,
            email: email || undefined,
            brokerageName,
            googleContactResourceName: c.resourceName || undefined,
            active: true,
          },
        });
        result.upsertedCount++;
      } catch (err: any) {
        result.errors.push(`Failed to upsert ${phoneE164}: ${err.message}`);
      }
    }

    return result;
  }
}

export const googleContactsD2SyncService = new GoogleContactsD2SyncService();
