/**
 * @file server/services/sales/secondarySaleRepository.service.ts
 * @description OOP Prisma repository for SecondarySaleDeal with safe in-memory test seam,
 *              24-hex ObjectId validation, atomic preconditions, and serialized checklist doc merge.
 * @compliance AEG-042 (< 350 lines), AEG-046 (OOP Repository), AEG-047
 */

import { randomBytes } from 'node:crypto';
import type { SalesBusinessActivity } from '../../../shared/contracts/salesActivity.types';
import { TRUSTEE_OFFICE_EMAIL } from '../../../shared/contracts/secondarySales.constants';
import type {
  MergedKycPdfEvidence,
  PdfDocumentEvidence,
  SecondarySaleChecklistDocs,
  SecondarySaleStage,
} from '../../../shared/contracts/secondarySales.types';
import { prisma } from '../../database.js';
import type { RawSecondarySaleDealRecord } from './trusteeDispatchPacket.fp';

const OBJECT_ID_HEX_REGEX = /^[a-fA-F0-9]{24}$/;
const DEAL_NUMBER_PREFIX = 'WC-SEC';

export interface SecondarySaleListFilter {
  readonly businessActivity?: SalesBusinessActivity;
  readonly stage?: SecondarySaleStage;
  readonly supervisorCode?: string;
}

export interface CreateSecondarySaleDealInput {
  readonly dealNumber: string;
  readonly propertyId?: string | null;
  readonly leadId?: string | null;
  readonly title: string;
  readonly location: string;
  readonly businessActivity: SalesBusinessActivity;
  readonly supervisorCode: string;
  readonly supervisorName: string;
  readonly supervisorChain: string;
  readonly stage: SecondarySaleStage;
  readonly salePriceAed: number;
  readonly commissionRatePct: number;
  readonly commissionAmountAed: number;
  readonly vatAmountAed: number;
  readonly totalCommissionWithVatAed: number;
  readonly vatInvoiceNumber?: string | null;
  readonly vatCleared?: boolean;
  readonly commissionCleared?: boolean;
  readonly hasPowerOfAttorney?: boolean;
  readonly poaAttested?: boolean;
  readonly requiresValuationReport?: boolean;
  readonly contractFActivated?: boolean;
  readonly contractFReference?: string | null;
  readonly sellerContactJson?: unknown;
  readonly buyerContactJson?: unknown;
  readonly poaHolderContactJson?: unknown;
  readonly checklistDocsJson?: unknown;
  readonly proposedAppointmentDate?: Date | null;
  readonly trusteeCenterName?: string | null;
  readonly trusteeRecipientEmail?: string;
}

export type UpdateSecondarySaleDealInput = Partial<
  Omit<CreateSecondarySaleDealInput, 'dealNumber' | 'businessActivity'>
> & {
  readonly appointmentLockedAt?: Date | null;
  readonly dispatchStatus?: string;
  readonly dispatchPacketJson?: unknown;
  readonly dispatchedAt?: Date | null;
  readonly completedAt?: Date | null;
};

export interface AtomicPrecondition {
  readonly expectedStage?: SecondarySaleStage;
  readonly requireUncompleted?: boolean;
  readonly allowedDispatchStatuses?: ReadonlyArray<string>;
}

export type AtomicUpdateResult =
  | { readonly ok: true; readonly record: RawSecondarySaleDealRecord }
  | { readonly ok: false; readonly reason: 'NOT_FOUND' | 'IMMUTABLE_COMPLETED_DEAL' | 'STAGE_CONFLICT' | 'DISPATCH_CONFLICT' };

export interface SecondarySalePrismaDelegate {
  findUnique(args: { where: { id?: string; dealNumber?: string } }): Promise<unknown>;
  findMany(args?: { where?: Record<string, unknown>; orderBy?: Record<string, 'asc' | 'desc'> }): Promise<unknown[]>;
  count(args?: { where?: Record<string, unknown> }): Promise<number>;
  create(args: { data: Record<string, unknown> }): Promise<unknown>;
  update(args: { where: { id: string }; data: Record<string, unknown> }): Promise<unknown>;
  updateMany(args: { where: Record<string, unknown>; data: Record<string, unknown> }): Promise<{ count: number }>;
}

export interface SecondarySaleRepositoryOptions {
  readonly delegate?: SecondarySalePrismaDelegate | null;
  readonly useMemoryFallback?: boolean;
}

function generateObjectIdHex(): string {
  return randomBytes(12).toString('hex');
}

function normalizeRecord(raw: unknown): RawSecondarySaleDealRecord {
  return raw as RawSecondarySaleDealRecord;
}

export class SecondarySaleRepositoryService {
  private readonly explicitDelegate?: SecondarySalePrismaDelegate | null;
  private readonly forceMemoryFallback: boolean;
  private readonly memoryStore = new Map<string, RawSecondarySaleDealRecord>();
  private readonly docMergeQueues = new Map<string, Promise<unknown>>();

  constructor(options: SecondarySaleRepositoryOptions = {}) {
    this.explicitDelegate = options.delegate;
    this.forceMemoryFallback = Boolean(options.useMemoryFallback);
  }

  isValidObjectId(value: string): boolean {
    return OBJECT_ID_HEX_REGEX.test(value.trim());
  }

  private getDelegate(): SecondarySalePrismaDelegate | null {
    if (this.forceMemoryFallback) return null;
    if (this.explicitDelegate !== undefined) return this.explicitDelegate;
    const candidate = (prisma as unknown as { secondarySaleDeal?: SecondarySalePrismaDelegate })?.secondarySaleDeal;
    return candidate && typeof candidate.findUnique === 'function' ? candidate : null;
  }

  async findByIdOrDealNumber(dealIdOrNumber: string): Promise<RawSecondarySaleDealRecord | null> {
    const key = dealIdOrNumber.trim();
    if (!key) return null;

    const delegate = this.getDelegate();
    if (!delegate) {
      if (this.isValidObjectId(key) && this.memoryStore.has(key)) {
        return this.memoryStore.get(key) ?? null;
      }
      for (const rec of this.memoryStore.values()) {
        if (rec.id === key || rec.dealNumber === key) return rec;
      }
      return null;
    }

    if (this.isValidObjectId(key)) {
      const byId = await delegate.findUnique({ where: { id: key } });
      if (byId) return normalizeRecord(byId);
    }
    const byNumber = await delegate.findUnique({ where: { dealNumber: key } });
    return byNumber ? normalizeRecord(byNumber) : null;
  }

  async findMany(filter: SecondarySaleListFilter = {}): Promise<RawSecondarySaleDealRecord[]> {
    const delegate = this.getDelegate();
    if (!delegate) {
      return Array.from(this.memoryStore.values())
        .filter((rec) =>
          (!filter.businessActivity || rec.businessActivity === filter.businessActivity) &&
          (!filter.stage || rec.stage === filter.stage) &&
          (!filter.supervisorCode || rec.supervisorCode === filter.supervisorCode),
        )
        .sort((a, b) => (b.createdAt ? new Date(b.createdAt).getTime() : 0) - (a.createdAt ? new Date(a.createdAt).getTime() : 0));
    }

    const where: Record<string, unknown> = {};
    if (filter.businessActivity) where.businessActivity = filter.businessActivity;
    if (filter.stage) where.stage = filter.stage;
    if (filter.supervisorCode) where.supervisorCode = filter.supervisorCode;
    const rows = await delegate.findMany({ where, orderBy: { createdAt: 'desc' } });
    return rows.map(normalizeRecord);
  }

  async generateNextDealNumber(): Promise<string> {
    const year = new Date().getUTCFullYear();
    const delegate = this.getDelegate();
    let seq = (delegate ? await delegate.count() : this.memoryStore.size) + 1;
    let candidate = `${DEAL_NUMBER_PREFIX}-${year}-${String(seq).padStart(4, '0')}`;
    while (await this.findByIdOrDealNumber(candidate)) {
      seq += 1;
      candidate = `${DEAL_NUMBER_PREFIX}-${year}-${String(seq).padStart(4, '0')}`;
    }
    return candidate;
  }

  async create(input: CreateSecondarySaleDealInput): Promise<RawSecondarySaleDealRecord> {
    const delegate = this.getDelegate();
    const recipient = input.trusteeRecipientEmail ?? TRUSTEE_OFFICE_EMAIL;
    if (!delegate) {
      const now = new Date();
      const record: RawSecondarySaleDealRecord = {
        id: generateObjectIdHex(), dealNumber: input.dealNumber, propertyId: input.propertyId ?? null,
        leadId: input.leadId ?? null, title: input.title, location: input.location,
        businessActivity: input.businessActivity, supervisorCode: input.supervisorCode,
        supervisorName: input.supervisorName, supervisorChain: input.supervisorChain, stage: input.stage,
        salePriceAed: input.salePriceAed, commissionRatePct: input.commissionRatePct,
        vatInvoiceNumber: input.vatInvoiceNumber ?? null, vatCleared: Boolean(input.vatCleared),
        commissionCleared: Boolean(input.commissionCleared), hasPowerOfAttorney: Boolean(input.hasPowerOfAttorney),
        poaAttested: Boolean(input.poaAttested), requiresValuationReport: Boolean(input.requiresValuationReport),
        contractFActivated: Boolean(input.contractFActivated), contractFReference: input.contractFReference ?? null,
        sellerContactJson: input.sellerContactJson ?? null, buyerContactJson: input.buyerContactJson ?? null,
        poaHolderContactJson: input.poaHolderContactJson ?? null, checklistDocsJson: input.checklistDocsJson ?? {},
        proposedAppointmentDate: input.proposedAppointmentDate ?? null, appointmentLockedAt: null,
        trusteeCenterName: input.trusteeCenterName ?? null, trusteeRecipientEmail: recipient,
        dispatchStatus: 'PENDING', dispatchPacketJson: null, dispatchedAt: null, completedAt: null,
        createdAt: now, updatedAt: now,
      };
      this.memoryStore.set(record.id, record);
      return record;
    }

    const created = await delegate.create({
      data: { ...input, trusteeRecipientEmail: recipient, dispatchStatus: 'PENDING' },
    });
    return normalizeRecord(created);
  }

  async updateById(id: string, input: UpdateSecondarySaleDealInput): Promise<RawSecondarySaleDealRecord> {
    const delegate = this.getDelegate();
    if (!delegate) {
      const existing = this.memoryStore.get(id);
      if (!existing) throw new Error(`SecondarySaleDeal ${id} not found`);
      const updated: RawSecondarySaleDealRecord = { ...existing, ...input, updatedAt: new Date() };
      this.memoryStore.set(id, updated);
      return updated;
    }
    const updated = await delegate.update({ where: { id }, data: input as Record<string, unknown> });
    return normalizeRecord(updated);
  }

  async mergeChecklistDoc(
    id: string,
    docKey: keyof SecondarySaleChecklistDocs,
    evidence: PdfDocumentEvidence | MergedKycPdfEvidence,
  ): Promise<RawSecondarySaleDealRecord> {
    const prev = this.docMergeQueues.get(id) ?? Promise.resolve();
    const next = prev.catch(() => undefined).then(async () => {
      const latest = await this.findByIdOrDealNumber(id);
      if (!latest) throw new Error(`SecondarySaleDeal ${id} not found`);
      const latestDocs = (latest.checklistDocsJson as Record<string, unknown> | null) ?? {};
      return this.updateById(latest.id, { checklistDocsJson: { ...latestDocs, [docKey]: evidence } });
    });
    this.docMergeQueues.set(id, next);
    try {
      return await next;
    } finally {
      if (this.docMergeQueues.get(id) === next) {
        this.docMergeQueues.delete(id);
      }
    }
  }

  async atomicUpdate(
    id: string,
    precondition: AtomicPrecondition,
    input: UpdateSecondarySaleDealInput,
  ): Promise<AtomicUpdateResult> {
    const delegate = this.getDelegate();
    if (!delegate) {
      const current = this.memoryStore.get(id);
      if (!current) return { ok: false, reason: 'NOT_FOUND' };
      if (precondition.requireUncompleted && current.completedAt) return { ok: false, reason: 'IMMUTABLE_COMPLETED_DEAL' };
      if (precondition.expectedStage && current.stage !== precondition.expectedStage) return { ok: false, reason: 'STAGE_CONFLICT' };
      if (
        precondition.allowedDispatchStatuses &&
        !precondition.allowedDispatchStatuses.includes(current.dispatchStatus ?? 'PENDING')
      ) {
        return { ok: false, reason: 'DISPATCH_CONFLICT' };
      }
      return { ok: true, record: await this.updateById(id, input) };
    }

    const where: Record<string, unknown> = { id };
    if (precondition.requireUncompleted) where.completedAt = null;
    if (precondition.expectedStage) where.stage = precondition.expectedStage;
    if (precondition.allowedDispatchStatuses) where.dispatchStatus = { in: [...precondition.allowedDispatchStatuses] };

    const result = await delegate.updateMany({ where, data: input as Record<string, unknown> });
    if (result.count === 0) {
      const current = await this.findByIdOrDealNumber(id);
      if (!current) return { ok: false, reason: 'NOT_FOUND' };
      if (precondition.requireUncompleted && current.completedAt) return { ok: false, reason: 'IMMUTABLE_COMPLETED_DEAL' };
      if (
        precondition.allowedDispatchStatuses &&
        !precondition.allowedDispatchStatuses.includes(current.dispatchStatus ?? 'PENDING')
      ) {
        return { ok: false, reason: 'DISPATCH_CONFLICT' };
      }
      return { ok: false, reason: 'STAGE_CONFLICT' };
    }

    const refreshed = await this.findByIdOrDealNumber(id);
    return refreshed ? { ok: true, record: refreshed } : { ok: false, reason: 'NOT_FOUND' };
  }

  clearMemoryStore(): void {
    this.memoryStore.clear();
    this.docMergeQueues.clear();
  }
}

export const secondarySaleRepository = new SecondarySaleRepositoryService();
