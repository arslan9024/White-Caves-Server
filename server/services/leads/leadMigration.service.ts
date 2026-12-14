/**
 * leadMigration.service.ts — Idempotent Historical Lead Ingestion & Deduplication job.
 * Imports normalized contacts (Tenant, Landlord, Buyer, Seller) with AED budget/cluster tags into Prisma.
 * AEG-042 (<350 lines) | AEG-046 (OOP/FP)
 */

import prisma from '../../lib/prisma.js';
import {
  deduplicateHistoricalLeads,
  type NormalizedHistoricalLead,
  type RawHistoricalLead,
} from './leadMigration.fp.js';

export interface LeadMigrationSummary {
  totalInput: number;
  dedupedCount: number;
  created: number;
  updated: number;
  skipped: number;
}

export class LeadMigrationService {
  public async ingestBatch(rawLeads: RawHistoricalLead[]): Promise<LeadMigrationSummary> {
    const normalized = deduplicateHistoricalLeads(rawLeads);
    let created = 0;
    let updated = 0;
    let skipped = 0;

    for (const lead of normalized) {
      const outcome = await this.upsertSingleLead(lead);
      if (outcome === 'created') created += 1;
      else if (outcome === 'updated') updated += 1;
      else skipped += 1;
    }

    return {
      totalInput: rawLeads.length,
      dedupedCount: normalized.length,
      created,
      updated,
      skipped,
    };
  }

  private async upsertSingleLead(lead: NormalizedHistoricalLead): Promise<'created' | 'updated' | 'skipped'> {
    const orConditions: Array<{ phone?: string; email?: string }> = [];
    if (lead.phone) orConditions.push({ phone: lead.phone });
    if (lead.email) orConditions.push({ email: lead.email });

    const existing = orConditions.length
      ? await prisma.lead.findFirst({ where: { OR: orConditions } })
      : null;

    if (!existing) {
      await prisma.lead.create({
        data: {
          name: lead.name,
          phone: lead.phone,
          tenantPhone: lead.roles.includes('TENANT') ? lead.phone : null,
          email: lead.email,
          roles: lead.roles,
          budget: lead.budget,
          budgetCurrency: lead.budgetCurrency,
          community: lead.community,
          tags: lead.tags,
          legacyYear: lead.legacyYear,
          source: lead.source,
          notes: lead.notes,
        },
      });
      return 'created';
    }

    const mergedRoles = Array.from(new Set([...(existing.roles ?? []), ...lead.roles]));
    const mergedTags = Array.from(new Set([...(existing.tags ?? []), ...lead.tags]));

    await prisma.lead.update({
      where: { id: existing.id },
      data: {
        roles: mergedRoles,
        tags: mergedTags,
        budget: existing.budget ?? lead.budget,
        community: existing.community ?? lead.community,
        email: existing.email ?? lead.email,
        phone: existing.phone ?? lead.phone,
      },
    });
    return 'updated';
  }
}

export const leadMigrationService = new LeadMigrationService();
