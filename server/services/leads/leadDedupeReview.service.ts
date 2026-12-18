/**
 * leadDedupeReview.service.ts — Stateful batch/merge & quarantine resolution
 * orchestrator for MongoDB/Prisma `Lead` records.
 * AEG-042 (< 350 lines) | AEG-046 (OOP service) | AEG-043-P | AEG-051
 */

import { prisma } from '../../database.js';
import { createLogger } from '../../utils/logger.js';
import { maskPhoneForLog, toE164 } from '../../../shared/phone/index.js';
import {
  buildSurvivorshipMergePlan,
  classifyQuarantinedPhone,
  DUPLICATE_PHONE_COLLISION_TAG,
  groupDuplicateCollisionClusters,
  MERGED_DUPLICATE_TAG,
  PHONE_QUARANTINED_TAG,
  QUARANTINE_ARCHIVED_TAG,
  QUARANTINE_RESOLVED_TAG,
  toQuarantineQueueItem,
  type DedupeCollisionCluster,
  type LeadDedupeRecord,
  type QuarantineClassification,
  type QuarantineQueueItem,
} from './leadDedupeReview.fp.js';

const log = createLogger('LeadDedupeReviewService');

interface PrismaLeadLike {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  tenantPhone: string | null;
  status: string;
  source: string;
  score: number;
  budget: number | null;
  notes: string | null;
  tags: string[];
  roles: string[];
  isPastClient: boolean;
  community: string | null;
  linkedPropertyId: string | null;
  createdAt: Date;
  _count?: {
    activities?: number;
    transactions?: number;
    offers?: number;
    viewings?: number;
  };
}

export interface LeadDedupePrismaClient {
  lead: {
    findMany: (args: Record<string, unknown>) => Promise<PrismaLeadLike[]>;
    findUnique: (args: Record<string, unknown>) => Promise<PrismaLeadLike | null>;
    count: (args: Record<string, unknown>) => Promise<number>;
    update: (args: Record<string, unknown>) => Promise<PrismaLeadLike>;
  };
  activity?: { updateMany: (args: Record<string, unknown>) => Promise<{ count: number }> };
  offer?: { updateMany: (args: Record<string, unknown>) => Promise<{ count: number }> };
  viewing?: { updateMany: (args: Record<string, unknown>) => Promise<{ count: number }> };
  transaction?: { updateMany: (args: Record<string, unknown>) => Promise<{ count: number }> };
}

export interface DedupeQueueResponse {
  readonly duplicateCollisionTotal: number;
  readonly phoneQuarantinedTotal: number;
  readonly clusters: readonly Omit<DedupeCollisionCluster, 'canonicalPhoneE164'>[];
  readonly quarantineItems: readonly QuarantineQueueItem[];
}

export interface MergeClusterResult {
  readonly survivorId: string;
  readonly mergedDuplicateIds: readonly string[];
  readonly canonicalPhoneMasked: string;
  readonly preservedRoles: readonly string[];
  readonly repointedRelations: number;
}

export interface ResolveQuarantineResult {
  readonly leadId: string;
  readonly action: 'RECOVER' | 'ARCHIVE';
  readonly classification: QuarantineClassification;
  readonly resolvedPhoneMasked: string | null;
}

function toRecord(row: PrismaLeadLike): LeadDedupeRecord {
  const c = row._count;
  const dealHistoryCount =
    (c?.transactions ?? 0) * 5 +
    (c?.offers ?? 0) * 3 +
    (c?.viewings ?? 0) * 2 +
    (c?.activities ?? 0);
  return { ...row, dealHistoryCount };
}

export class LeadDedupeReviewService {
  private readonly db: LeadDedupePrismaClient;

  constructor(dbClient?: LeadDedupePrismaClient) {
    this.db = dbClient ?? (prisma as unknown as LeadDedupePrismaClient);
  }

  public async getDedupeQueue(params: {
    limit?: number;
    offset?: number;
  } = {}): Promise<DedupeQueueResponse> {
    const limit = Math.min(Math.max(params.limit ?? 50, 1), 200);
    const offset = Math.max(params.offset ?? 0, 0);

    const [duplicateCollisionTotal, phoneQuarantinedTotal, duplicateRows, quarantineRows] =
      await Promise.all([
        this.db.lead.count({ where: { tags: { has: DUPLICATE_PHONE_COLLISION_TAG } } }),
        this.db.lead.count({ where: { tags: { has: PHONE_QUARANTINED_TAG } } }),
        this.db.lead.findMany({
          where: { tags: { has: DUPLICATE_PHONE_COLLISION_TAG } },
          take: limit * 4,
          skip: offset,
          orderBy: { createdAt: 'asc' },
          include: {
            _count: {
              select: { activities: true, transactions: true, offers: true, viewings: true },
            },
          },
        }),
        this.db.lead.findMany({
          where: { tags: { has: PHONE_QUARANTINED_TAG } },
          take: limit,
          skip: offset,
          orderBy: { createdAt: 'asc' },
        }),
      ]);

    const clusters = groupDuplicateCollisionClusters(duplicateRows.map(toRecord))
      .slice(0, limit)
      .map(({ canonicalPhoneE164: _raw, ...maskedCluster }) => maskedCluster);

    const quarantineItems = quarantineRows.map((row) => toQuarantineQueueItem(toRecord(row)));

    return {
      duplicateCollisionTotal,
      phoneQuarantinedTotal,
      clusters,
      quarantineItems,
    };
  }

  public async mergeDuplicateCluster(input: {
    survivorId: string;
    duplicateIds: readonly string[];
    actorId: string;
  }): Promise<MergeClusterResult> {
    const uniqueDupIds = Array.from(new Set(input.duplicateIds)).filter(
      (id) => id && id !== input.survivorId,
    );
    if (!input.survivorId || uniqueDupIds.length === 0) {
      throw new Error('INVALID_MERGE_INPUT: survivorId and at least one distinct duplicateId are required');
    }

    const rows = await this.db.lead.findMany({
      where: { id: { in: [input.survivorId, ...uniqueDupIds] } },
      include: {
        _count: { select: { activities: true, transactions: true, offers: true, viewings: true } },
      },
    });

    const survivorRow = rows.find((r) => r.id === input.survivorId);
    if (!survivorRow) {
      throw new Error(`SURVIVOR_NOT_FOUND: ${input.survivorId}`);
    }
    const duplicateRows = rows.filter((r) => uniqueDupIds.includes(r.id));
    if (duplicateRows.length === 0) {
      throw new Error('DUPLICATES_NOT_FOUND: no matching duplicate lead records');
    }

    const plan = buildSurvivorshipMergePlan(toRecord(survivorRow), duplicateRows.map(toRecord));

    await this.db.lead.update({
      where: { id: plan.survivorId },
      data: {
        phone: plan.canonicalPhoneE164 ?? survivorRow.phone,
        tenantPhone: plan.canonicalPhoneE164 ?? survivorRow.tenantPhone,
        email: plan.mergedEmail,
        budget: plan.mergedBudget,
        score: plan.mergedScore,
        isPastClient: plan.mergedIsPastClient,
        community: plan.mergedCommunity,
        linkedPropertyId: plan.mergedLinkedPropertyId,
        roles: [...plan.mergedRoles],
        tags: [...plan.mergedTags],
        notes: plan.mergedNotes,
      },
    });

    let repointedRelations = 0;
    const dupIds = duplicateRows.map((d) => d.id);
    for (const rel of [this.db.activity, this.db.offer, this.db.viewing, this.db.transaction]) {
      if (rel?.updateMany) {
        const res = await rel.updateMany({
          where: { leadId: { in: dupIds } },
          data: { leadId: plan.survivorId },
        });
        repointedRelations += res.count;
      }
    }

    for (const dup of duplicateRows) {
      const nextTags = Array.from(
        new Set([
          ...dup.tags.filter((t) => t !== DUPLICATE_PHONE_COLLISION_TAG),
          MERGED_DUPLICATE_TAG,
        ]),
      );
      await this.db.lead.update({
        where: { id: dup.id },
        data: {
          status: 'CLOSED_LOST',
          tags: nextTags,
          notes: `${dup.notes ? `${dup.notes}\n` : ''}[MERGED_INTO:${plan.survivorId}]`,
        },
      });
    }

    const maskedPhone = maskPhoneForLog(plan.canonicalPhoneE164);
    log.info(
      `[AEG-043-P] Actor ${input.actorId} merged ${dupIds.length} duplicate(s) into ${plan.survivorId} (${maskedPhone})`,
    );

    return {
      survivorId: plan.survivorId,
      mergedDuplicateIds: dupIds,
      canonicalPhoneMasked: maskedPhone,
      preservedRoles: plan.mergedRoles,
      repointedRelations,
    };
  }

  public async resolveQuarantinedLead(input: {
    leadId: string;
    action: 'RECOVER' | 'ARCHIVE';
    overridePhone?: string;
    actorId: string;
  }): Promise<ResolveQuarantineResult> {
    const lead = await this.db.lead.findUnique({ where: { id: input.leadId } });
    if (!lead) {
      throw new Error(`LEAD_NOT_FOUND: ${input.leadId}`);
    }

    const rawCandidate = input.overridePhone?.trim() || lead.tenantPhone || lead.phone;
    const classified = classifyQuarantinedPhone(rawCandidate);
    const cleanedTags = lead.tags.filter((t) => t !== PHONE_QUARANTINED_TAG);

    if (input.action === 'ARCHIVE') {
      await this.db.lead.update({
        where: { id: lead.id },
        data: {
          tags: Array.from(new Set([...cleanedTags, QUARANTINE_ARCHIVED_TAG])),
        },
      });
      log.info(`[AEG-043-P] Actor ${input.actorId} archived quarantined lead ${lead.id} (${classified.classification})`);
      return {
        leadId: lead.id,
        action: 'ARCHIVE',
        classification: classified.classification,
        resolvedPhoneMasked: null,
      };
    }

    const normalized = input.overridePhone ? toE164(input.overridePhone) : classified.suggestedE164;
    if (!normalized) {
      throw new Error(`UNRECOVERABLE_PHONE: classification=${classified.classification}`);
    }

    await this.db.lead.update({
      where: { id: lead.id },
      data: {
        phone: normalized,
        tenantPhone: normalized,
        tags: Array.from(new Set([...cleanedTags, QUARANTINE_RESOLVED_TAG])),
      },
    });

    const masked = maskPhoneForLog(normalized);
    log.info(`[AEG-043-P] Actor ${input.actorId} recovered quarantined lead ${lead.id} -> ${masked}`);

    return {
      leadId: lead.id,
      action: 'RECOVER',
      classification: classified.classification,
      resolvedPhoneMasked: masked,
    };
  }
}

export const leadDedupeReviewService = new LeadDedupeReviewService();
