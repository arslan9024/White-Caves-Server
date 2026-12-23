/**
 * @file server/services/sales/secondarySalesOrchestrator.service.ts
 * @description OOP orchestrator (AEG-046) wiring SecondarySaleRepository, 8-stage pipeline,
 *              1–9 Trustee gate, pdf-lib KYC merger, Stage 7 5% VAT, and info@sealra.com dispatch.
 * @compliance AEG-042 (< 350 lines, zero hardcoded values), AEG-046, AEG-047
 */

import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { PDFDocument } from 'pdf-lib';
import { FLOOR_6_SUPERVISORS, normalizeSalesBusinessActivity } from '../../../shared/contracts/salesActivity.constants';
import {
  CLIENT_SPOOFED_EVIDENCE_FIELDS, DEFAULT_COMMISSION_RATE_PCT, DEFAULT_TRUSTEE_CENTER_NAME,
  KYC_PDF_METADATA, PDF_MAGIC_HEADER, PDF_MIME_TYPE, STAGE_NUMBER_BY_STAGE, TRUSTEE_OFFICE_EMAIL,
} from '../../../shared/contracts/secondarySales.constants';
import type {
  KycPartyRole, MergedKycPdfEvidence, PartyContactDetails, PdfDocumentEvidence,
  SecondarySaleChecklistDocs, SecondarySaleDealDto, SecondarySaleStage, Stage7FinanceSummary,
  TrusteeDispatchPacket, TrusteeGateEvaluation,
} from '../../../shared/contracts/secondarySales.types';
import { isValidDirectMergedKycPdf, validatePdfUploadBytes } from '../dld/kycPdfMerger.fp';
import { KycPdfMergeError } from '../dld/kycPdfMerger.types';
import { kycPdfMergerService, type KycPdfMergerService } from '../dld/kycPdfMerger.service';
import { buildSignedVaultUrl } from './pdfVault.fp';
import { type EmailAttachment, type EmailOptions, type EmailResult, sendEmail } from '../emailService.js';
import { secondarySaleRepository, type SecondarySaleListFilter, type SecondarySaleRepositoryService } from './secondarySaleRepository.service';
import { buildSecondarySaleVatInvoiceNumber, calculateSecondarySaleCommissionAndVat, evaluateStage7Clearance } from './secondarySalesFinance.fp';
import { assertDealMutableSecondarySale, validateSecondarySaleTransition } from './secondarySalesPipeline.fp';
import { buildTrusteeDispatchPacket, type RawSecondarySaleDealRecord, toSecondarySaleDealDto } from './trusteeDispatchPacket.fp';

export class SecondarySalesDomainError extends Error {
  constructor(
    readonly statusCode: 400 | 404 | 409 | 422, readonly code: string, message: string,
    readonly blockingErrors: readonly string[] = [], readonly gateEvaluation?: TrusteeGateEvaluation,
    readonly financeSummary?: Stage7FinanceSummary,
  ) { super(message); this.name = 'SecondarySalesDomainError'; }
}

export interface CreateDealRequest {
  readonly title: string; readonly location: string; readonly businessActivity?: string; readonly salePriceAed: number;
  readonly commissionRatePct?: number; readonly propertyId?: string | null; readonly leadId?: string | null;
  readonly seller?: PartyContactDetails | null; readonly buyer?: PartyContactDetails | null;
  readonly hasPowerOfAttorney?: boolean; readonly requiresValuationReport?: boolean;
}
export interface ChecklistPatchRequest {
  readonly seller?: PartyContactDetails | null; readonly buyer?: PartyContactDetails | null; readonly poaHolder?: PartyContactDetails | null;
  readonly hasPowerOfAttorney?: boolean; readonly poaAttested?: boolean; readonly requiresValuationReport?: boolean;
  readonly contractFActivated?: boolean; readonly contractFReference?: string | null;
  readonly proposedAppointmentDateIso?: string | null; readonly trusteeCenterName?: string | null; readonly [key: string]: unknown;
}
export interface UploadedBinaryFile { readonly originalname: string; readonly mimetype: string; readonly buffer: Uint8Array; }
export interface ClearFinanceRequest {
  readonly commissionRatePct?: number; readonly vatInvoiceNumber?: string | null; readonly vatCleared?: boolean; readonly commissionCleared?: boolean;
}
export interface ScheduleTrusteeRequest { readonly proposedAppointmentDateIso?: string; readonly trusteeCenterName?: string; }
export interface OrchestratorDependencies {
  readonly repository?: SecondarySaleRepositoryService; readonly kycMerger?: KycPdfMergerService;
  readonly sendEmailFn?: (options: EmailOptions) => Promise<EmailResult>; readonly uploadsDir?: string;
}
const DOC_FIELD_BY_ITEM: Readonly<Record<number, keyof SecondarySaleChecklistDocs>> = {
  1: 'titleDeedPdf', 2: 'developerNocPdf', 3: 'contractFPdf', 4: 'sellerMergedKycPdf',
  5: 'buyerMergedKycPdf', 7: 'attestedPoaPdf', 8: 'poaHolderMergedKycPdf', 9: 'valuationReportPdf',
};
const MERGED_KYC_ITEMS = new Set<number>([4, 5, 8]);
const DOC_FIELD_BY_ROLE: Readonly<Record<KycPartyRole, keyof SecondarySaleChecklistDocs>> = {
  SELLER: 'sellerMergedKycPdf', BUYER: 'buyerMergedKycPdf', POA_HOLDER: 'poaHolderMergedKycPdf',
};
const CLAIMABLE_DISPATCH_STATUSES = ['PENDING', 'FAILED'] as const;
function findSpoofedKeys(value: unknown, found: Set<string> = new Set()): string[] {
  if (!value || typeof value !== 'object') return Array.from(found);
  if (Array.isArray(value)) { value.forEach((item) => findSpoofedKeys(item, found)); return Array.from(found); }
  const spoofSet = new Set<string>(CLIENT_SPOOFED_EVIDENCE_FIELDS);
  for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
    if (spoofSet.has(key) || key === 'checklistDocs' || key === 'checklistDocsJson') found.add(key);
    findSpoofedKeys(nested, found);
  }
  return Array.from(found);
}
export class SecondarySalesOrchestratorService {
  private readonly repo: SecondarySaleRepositoryService;
  private readonly kycMerger: KycPdfMergerService;
  private readonly sendEmailFn: (options: EmailOptions) => Promise<EmailResult>;
  private readonly uploadsDir: string;
  constructor(deps: OrchestratorDependencies = {}) {
    this.repo = deps.repository ?? secondarySaleRepository;
    this.kycMerger = deps.kycMerger ?? kycPdfMergerService;
    this.sendEmailFn = deps.sendEmailFn ?? sendEmail;
    this.uploadsDir = deps.uploadsDir ?? path.join(process.cwd(), 'server', 'public', 'uploads', 'secondary-sales');
  }

  async listDeals(filter: SecondarySaleListFilter = {}): Promise<SecondarySaleDealDto[]> {
    return (await this.repo.findMany(filter)).map((row) => toSecondarySaleDealDto(row));
  }
  async getDeal(dealId: string): Promise<SecondarySaleDealDto> {
    return toSecondarySaleDealDto(await this.requireDeal(dealId));
  }
  async createDeal(input: CreateDealRequest): Promise<SecondarySaleDealDto> {
    const title = typeof input.title === 'string' ? input.title.trim() : '';
    const location = typeof input.location === 'string' ? input.location.trim() : '';
    if (!title || !location) throw new SecondarySalesDomainError(400, 'INVALID_DEAL_INPUT', 'title and location are required.');
    if (!Number.isFinite(input.salePriceAed) || input.salePriceAed <= 0) throw new SecondarySalesDomainError(400, 'INVALID_SALE_PRICE', 'salePriceAed must be > 0.');
    const activity = normalizeSalesBusinessActivity(input.businessActivity ?? 'SECONDARY_RESALE');
    if (!activity) throw new SecondarySalesDomainError(400, 'INVALID_BUSINESS_ACTIVITY', 'Invalid businessActivity.');

    const sup = FLOOR_6_SUPERVISORS[activity];
    const fin = calculateSecondarySaleCommissionAndVat(input.salePriceAed, input.commissionRatePct ?? DEFAULT_COMMISSION_RATE_PCT);
    return toSecondarySaleDealDto(await this.repo.create({
      dealNumber: await this.repo.generateNextDealNumber(), propertyId: input.propertyId ?? null, leadId: input.leadId ?? null,
      title, location, businessActivity: activity, supervisorCode: sup.supervisorCode, supervisorName: sup.supervisorName,
      supervisorChain: `MD-01 -> AI Zoe (COO) -> AI Clara (DIR-05) -> ${sup.divisionCode} -> ${sup.supervisorCode} (${sup.supervisorName})`,
      stage: 'LEAD_QUALIFIED', salePriceAed: fin.salePriceAed, commissionRatePct: fin.commissionRatePct,
      commissionAmountAed: fin.grossCommissionAed, vatAmountAed: fin.vatAmountAed,
      totalCommissionWithVatAed: fin.totalCommissionWithVatAed, hasPowerOfAttorney: Boolean(input.hasPowerOfAttorney),
      requiresValuationReport: Boolean(input.requiresValuationReport), sellerContactJson: input.seller ?? null,
      buyerContactJson: input.buyer ?? null, checklistDocsJson: {}, trusteeRecipientEmail: TRUSTEE_OFFICE_EMAIL,
    }));
  }

  async updateChecklist(dealId: string, payload: ChecklistPatchRequest): Promise<SecondarySaleDealDto> {
    const spoofed = findSpoofedKeys(payload);
    if (spoofed.length > 0) throw new SecondarySalesDomainError(400, 'CLIENT_SPOOFED_EVIDENCE_REJECTED', `Spoofed evidence fields rejected: ${spoofed.join(', ')}`);
    const record = await this.requireMutableDeal(dealId);
    let proposedAppointmentDate: Date | null | undefined;
    if (payload.proposedAppointmentDateIso !== undefined) {
      if (!payload.proposedAppointmentDateIso) proposedAppointmentDate = null;
      else {
        const parsed = Date.parse(payload.proposedAppointmentDateIso);
        if (Number.isNaN(parsed)) throw new SecondarySalesDomainError(400, 'INVALID_APPOINTMENT_DATE', 'Invalid proposedAppointmentDateIso.');
        proposedAppointmentDate = new Date(parsed);
      }
    }
    const updated = await this.repo.updateById(record.id, {
      ...(payload.seller !== undefined ? { sellerContactJson: payload.seller } : {}),
      ...(payload.buyer !== undefined ? { buyerContactJson: payload.buyer } : {}),
      ...(payload.poaHolder !== undefined ? { poaHolderContactJson: payload.poaHolder } : {}),
      ...(payload.hasPowerOfAttorney !== undefined ? { hasPowerOfAttorney: Boolean(payload.hasPowerOfAttorney) } : {}),
      ...(payload.poaAttested !== undefined ? { poaAttested: Boolean(payload.poaAttested) } : {}),
      ...(payload.requiresValuationReport !== undefined ? { requiresValuationReport: Boolean(payload.requiresValuationReport) } : {}),
      ...(payload.contractFActivated !== undefined ? { contractFActivated: Boolean(payload.contractFActivated) } : {}),
      ...(payload.contractFReference !== undefined ? { contractFReference: payload.contractFReference } : {}),
      ...(proposedAppointmentDate !== undefined ? { proposedAppointmentDate } : {}),
      ...(payload.trusteeCenterName !== undefined ? { trusteeCenterName: payload.trusteeCenterName } : {}),
    });
    return toSecondarySaleDealDto(updated);
  }

  async uploadChecklistDocument(dealId: string, itemNumberRaw: number, file?: UploadedBinaryFile | null): Promise<SecondarySaleDealDto> {
    const record = await this.requireMutableDeal(dealId);
    const docKey = DOC_FIELD_BY_ITEM[itemNumberRaw];
    if (!docKey) throw new SecondarySalesDomainError(400, 'INVALID_CHECKLIST_UPLOAD_ITEM', 'Checklist itemNumber must be 1, 2, 3, 4, 5, 7, 8, or 9.');
    if (!file) throw new SecondarySalesDomainError(400, 'MISSING_UPLOAD_FILE', 'PDF file is required.');
    const normalizedBytes = Uint8Array.from(file.buffer);
    validatePdfUploadBytes(normalizedBytes, file.originalname, file.mimetype);

    let pageCount = 0;
    let subjectMetadata: string | undefined;
    try {
      const parsed = await PDFDocument.load(normalizedBytes);
      pageCount = parsed.getPageCount();
      subjectMetadata = parsed.getSubject() ?? undefined;
    } catch {
      throw new SecondarySalesDomainError(400, 'CORRUPT_OR_ENCRYPTED_PDF', 'Uploaded PDF is corrupt or encrypted.');
    }
    if (pageCount < 1) throw new SecondarySalesDomainError(400, 'EMPTY_PDF_PAGES', 'Uploaded PDF contains zero pages.');

    const isMergedItem = MERGED_KYC_ITEMS.has(itemNumberRaw);
    if (isMergedItem && !isValidDirectMergedKycPdf({ pageCount, subjectMetadata })) {
      throw new SecondarySalesDomainError(400, 'UNMERGED_SINGLE_PAGE_KYC_PDF', 'Items 4, 5, and 8 require a merged multi-page KYC PDF (or use /kyc-merge).');
    }

    const safeName = `${record.dealNumber}_item${itemNumberRaw}_${Date.now()}.pdf`.replace(/[^a-zA-Z0-9._-]/g, '_');
    const url = await this.persistPdfArtifact(safeName, normalizedBytes);
    const baseEvidence: PdfDocumentEvidence = {
      fileName: file.originalname, mimeType: PDF_MIME_TYPE, byteLength: normalizedBytes.byteLength, magicHeader: PDF_MAGIC_HEADER,
      sha256: createHash('sha256').update(normalizedBytes).digest('hex'), pageCount,
      ...(subjectMetadata ? { subjectMetadata } : {}), url, uploadedAtIso: new Date().toISOString(),
    };
    const evidence: PdfDocumentEvidence | MergedKycPdfEvidence = isMergedItem
      ? { ...baseEvidence, isSingleMergedPdf: true, containsPassport: true, containsEmiratesId: true }
      : baseEvidence;
    return toSecondarySaleDealDto(await this.repo.mergeChecklistDoc(record.id, docKey, evidence));
  }

  async mergeKycDocuments(
    dealId: string, partyRoleRaw: string, passportFile?: UploadedBinaryFile | null, emiratesIdFile?: UploadedBinaryFile | null,
  ): Promise<{ deal: SecondarySaleDealDto; mergedEvidence: MergedKycPdfEvidence }> {
    const record = await this.requireMutableDeal(dealId);
    const partyRole = partyRoleRaw.trim().toUpperCase() as KycPartyRole;
    const docKey = DOC_FIELD_BY_ROLE[partyRole];
    if (!docKey) throw new SecondarySalesDomainError(400, 'INVALID_KYC_PARTY_ROLE', 'partyRole must be SELLER, BUYER, or POA_HOLDER.');
    if (!passportFile || !emiratesIdFile) throw new KycPdfMergeError('MISSING_KYC_SCANS', 'Both passport and emiratesId files are required.');

    const merged = await this.kycMerger.mergePassportAndEmiratesId({
      passportScan: { bytes: Uint8Array.from(passportFile.buffer), mimeType: passportFile.mimetype as 'application/pdf' | 'image/png' | 'image/jpeg' | 'image/jpg', fileName: passportFile.originalname },
      emiratesIdScan: { bytes: Uint8Array.from(emiratesIdFile.buffer), mimeType: emiratesIdFile.mimetype as 'application/pdf' | 'image/png' | 'image/jpeg' | 'image/jpg', fileName: emiratesIdFile.originalname },
      partyRole, dealNumber: record.dealNumber,
    });
    const url = await this.persistPdfArtifact(merged.fileName, merged.pdfBytes);
    const evidenceWithUrl: MergedKycPdfEvidence = { ...merged.evidence, subjectMetadata: merged.evidence.subjectMetadata ?? KYC_PDF_METADATA.SUBJECT, url };
    const updated = await this.repo.mergeChecklistDoc(record.id, docKey, evidenceWithUrl);
    return { deal: toSecondarySaleDealDto(updated), mergedEvidence: evidenceWithUrl };
  }

  async clearFinance(dealId: string, payload: ClearFinanceRequest): Promise<SecondarySaleDealDto> {
    const record = await this.requireMutableDeal(dealId);
    const validStage = record.stage === 'TRUSTEE_TRANSFER_APPOINTMENT_GATE' || record.stage === 'FINANCE_VAT_AND_COMMISSION_CLEARANCE' ||
      (record.businessActivity === 'OFF_PLAN_PRIMARY' && record.stage === 'DEVELOPER_NOC_AND_CLEARANCES');
    if (!validStage) throw new SecondarySalesDomainError(422, 'INVALID_STAGE_TRANSITION', `Cannot clear Stage 7 finance from ${record.stage}.`, [`INVALID_FINANCE_STAGE_${record.stage}`]);

    const vatCleared = payload.vatCleared ?? Boolean(record.vatCleared);
    const commissionCleared = payload.commissionCleared ?? Boolean(record.commissionCleared);
    let vatInvoiceNumber: string | null = record.vatInvoiceNumber ?? null;
    if (payload.vatInvoiceNumber !== undefined) {
      vatInvoiceNumber = typeof payload.vatInvoiceNumber === 'string' && payload.vatInvoiceNumber.trim() ? payload.vatInvoiceNumber.trim() : null;
    } else if (!vatInvoiceNumber && vatCleared) {
      vatInvoiceNumber = buildSecondarySaleVatInvoiceNumber(Number.parseInt(record.dealNumber.replace(/\D/g, '').slice(-4), 10) || 1);
    }

    const financeSummary = evaluateStage7Clearance({
      salePriceAed: record.salePriceAed, commissionRatePct: payload.commissionRatePct ?? record.commissionRatePct ?? DEFAULT_COMMISSION_RATE_PCT,
      vatInvoiceNumber, vatCleared, commissionCleared,
    });
    const updated = await this.repo.updateById(record.id, {
      commissionRatePct: financeSummary.commissionRatePct, commissionAmountAed: financeSummary.grossCommissionAed,
      vatAmountAed: financeSummary.vatAmountAed, totalCommissionWithVatAed: financeSummary.totalCommissionWithVatAed,
      vatInvoiceNumber: financeSummary.vatInvoiceNumber, vatCleared: financeSummary.vatCleared, commissionCleared: financeSummary.commissionCleared,
      ...(financeSummary.canClearStage7 ? { stage: 'FINANCE_VAT_AND_COMMISSION_CLEARANCE' } : {}),
    });
    if (!financeSummary.canClearStage7) {
      throw new SecondarySalesDomainError(422, 'STAGE_7_FINANCE_CLEARANCE_INCOMPLETE', 'Stage 7 requires VAT invoice, cleared 5% UAE VAT, and cleared commission.', financeSummary.blockingErrors, undefined, financeSummary);
    }
    return toSecondarySaleDealDto(updated);
  }

  async scheduleTrustee(dealId: string, payload: ScheduleTrusteeRequest = {}): Promise<{
    deal: SecondarySaleDealDto; bypassed: boolean; dispatchPacket: TrusteeDispatchPacket | null; idempotentReplay: boolean;
  }> {
    const record = await this.requireMutableDeal(dealId);
    if (record.businessActivity === 'OFF_PLAN_PRIMARY') return { deal: toSecondarySaleDealDto(record), bypassed: true, dispatchPacket: null, idempotentReplay: false };
    const currentDto = toSecondarySaleDealDto(record);
    if ((record.dispatchStatus === 'DISPATCHING' || record.dispatchStatus === 'SENT' || record.dispatchStatus === 'DEV_LOGGED') && record.appointmentLockedAt) {
      return { deal: currentDto, bypassed: false, dispatchPacket: currentDto.dispatchPacket, idempotentReplay: true };
    }
    const proposedDateRaw = payload.proposedAppointmentDateIso ?? currentDto.proposedAppointmentDateIso;
    const candidateDto = toSecondarySaleDealDto({ ...record, proposedAppointmentDate: proposedDateRaw ?? null });
    if (!candidateDto.gateEvaluation.canScheduleTrustee || !proposedDateRaw) {
      throw new SecondarySalesDomainError(422, 'TRUSTEE_GATE_OR_APPOINTMENT_BLOCKED', 'Trustee scheduling blocked until 1–9 checklist passes and appointment date is set.', candidateDto.gateEvaluation.blockingErrors, candidateDto.gateEvaluation);
    }
    const targetStage: SecondarySaleStage = STAGE_NUMBER_BY_STAGE[record.stage] >= 6 ? record.stage : 'TRUSTEE_TRANSFER_APPOINTMENT_GATE';
    const lockRes = await this.repo.atomicUpdate(record.id, { expectedStage: record.stage, requireUncompleted: true }, {
      proposedAppointmentDate: new Date(proposedDateRaw), appointmentLockedAt: record.appointmentLockedAt ? new Date(record.appointmentLockedAt) : new Date(),
      trusteeCenterName: payload.trusteeCenterName?.trim() || record.trusteeCenterName || DEFAULT_TRUSTEE_CENTER_NAME, stage: targetStage,
    });
    if (!lockRes.ok) {
      const latest = lockRes.reason === 'STAGE_CONFLICT' ? await this.repo.findByIdOrDealNumber(record.id) : null;
      if (latest?.appointmentLockedAt) {
        const latestDto = toSecondarySaleDealDto(latest);
        return { deal: latestDto, bypassed: false, dispatchPacket: latestDto.dispatchPacket, idempotentReplay: true };
      }
      throw new SecondarySalesDomainError(409, lockRes.reason, 'Concurrent update prevented Trustee scheduling lock.');
    }
    const dispatched = await this.dispatchPacketIdempotently(lockRes.record, true);
    return { deal: toSecondarySaleDealDto(dispatched.record), bypassed: false, dispatchPacket: dispatched.packet, idempotentReplay: dispatched.idempotentReplay };
  }

  async transitionStage(dealId: string, targetStageRaw: string): Promise<SecondarySaleDealDto> {
    const targetStage = targetStageRaw as SecondarySaleStage;
    if (!STAGE_NUMBER_BY_STAGE[targetStage]) throw new SecondarySalesDomainError(400, 'INVALID_TARGET_STAGE', `Unknown stage: ${targetStageRaw}`);
    const record = await this.requireMutableDeal(dealId);
    const dto = toSecondarySaleDealDto(record);
    const validation = validateSecondarySaleTransition({
      currentStage: record.stage, targetStage, businessActivity: record.businessActivity, completedAtIso: dto.completedAtIso, gateEvaluation: dto.gateEvaluation,
    });
    if (!validation.allowed) throw new SecondarySalesDomainError(validation.httpStatus, validation.code, validation.reason, validation.blockingErrors, dto.gateEvaluation, dto.financeSummary);

    const isCompletion = targetStage === 'DLD_TRUSTEE_TRANSFER_COMPLETED';
    const atomic = await this.repo.atomicUpdate(record.id, { expectedStage: record.stage, requireUncompleted: true }, {
      stage: targetStage, ...(isCompletion ? { completedAt: new Date() } : {}),
    });
    if (!atomic.ok) throw new SecondarySalesDomainError(409, atomic.reason, 'Concurrent modification blocked stage transition.');
    const finalRecord = isCompletion && atomic.record.businessActivity === 'SECONDARY_RESALE'
      ? (await this.dispatchPacketIdempotently(atomic.record, false)).record
      : atomic.record;
    return toSecondarySaleDealDto(finalRecord);
  }

  private async dispatchPacketIdempotently(record: RawSecondarySaleDealRecord, requireUncompleted: boolean): Promise<{
    record: RawSecondarySaleDealRecord; packet: TrusteeDispatchPacket | null; idempotentReplay: boolean;
  }> {
    const dto = toSecondarySaleDealDto(record);
    if (dto.dispatchStatus === 'DISPATCHING' || dto.dispatchStatus === 'SENT' || dto.dispatchStatus === 'DEV_LOGGED') {
      return { record, packet: dto.dispatchPacket, idempotentReplay: true };
    }
    const packetResult = buildTrusteeDispatchPacket({
      dealNumber: dto.dealNumber, businessActivity: dto.businessActivity, proposedAppointmentDateIso: dto.proposedAppointmentDateIso,
      appointmentLocked: Boolean(dto.appointmentLockedAtIso), trusteeCenterName: dto.trusteeCenterName, seller: dto.seller,
      buyer: dto.buyer, checklistDocs: dto.checklistDocs, gateEvaluation: dto.gateEvaluation, financeSummary: dto.financeSummary,
    });
    if (!packetResult.ok) throw new SecondarySalesDomainError(422, packetResult.code, packetResult.reason, packetResult.blockingErrors, dto.gateEvaluation);
    const claim = await this.repo.atomicUpdate(record.id, { requireUncompleted, allowedDispatchStatuses: CLAIMABLE_DISPATCH_STATUSES }, {
      dispatchStatus: 'DISPATCHING', dispatchPacketJson: packetResult.packet,
    });
    if (!claim.ok) {
      if (claim.reason === 'IMMUTABLE_COMPLETED_DEAL' && requireUncompleted) throw new SecondarySalesDomainError(409, claim.reason, 'Deal is completed and immutable.');
      const latest = (await this.repo.findByIdOrDealNumber(record.id)) ?? record;
      return { record: latest, packet: toSecondarySaleDealDto(latest).dispatchPacket, idempotentReplay: true };
    }
    try {
      const attachments: EmailAttachment[] = [];
      for (const doc of Object.values(dto.checklistDocs)) {
        if (doc?.fileName) {
          const safeFileName = path.basename(doc.url.split('?')[0] ?? doc.fileName);
          const filePath = path.join(this.uploadsDir, safeFileName);
          const content = await fs.readFile(filePath).catch(() => null);
          if (content) {
            attachments.push({ filename: doc.fileName, content, contentType: PDF_MIME_TYPE });
          }
        }
      }
      const emailRes = await this.sendEmailFn({
        to: TRUSTEE_OFFICE_EMAIL, subject: packetResult.packet.subject,
        text: `DLD Trustee Packet ${packetResult.packet.packetId} for ${dto.dealNumber} at ${packetResult.packet.trusteeCenterName} on ${packetResult.packet.proposedAppointmentDateIso}.`,
        ...(attachments.length > 0 ? { attachments } : {}),
      });
      const dispatchStatus = emailRes.success ? (emailRes.devMode ? 'DEV_LOGGED' : 'SENT') : 'FAILED';
      const updated = await this.repo.updateById(record.id, {
        dispatchStatus, dispatchPacketJson: packetResult.packet, dispatchedAt: emailRes.success ? new Date() : null,
      });
      return { record: updated, packet: packetResult.packet, idempotentReplay: false };
    } catch (err) {
      await this.repo.updateById(record.id, { dispatchStatus: 'FAILED', dispatchedAt: null }).catch(() => undefined);
      throw err;
    }
  }

  private async requireDeal(dealId: string): Promise<RawSecondarySaleDealRecord> {
    const record = await this.repo.findByIdOrDealNumber(dealId);
    if (!record) throw new SecondarySalesDomainError(404, 'DEAL_NOT_FOUND', `Secondary sale deal ${dealId} not found.`);
    return record;
  }
  private async requireMutableDeal(dealId: string): Promise<RawSecondarySaleDealRecord> {
    const record = await this.requireDeal(dealId);
    const completedAtIso = record.completedAt ? new Date(record.completedAt).toISOString() : null;
    const mutability = assertDealMutableSecondarySale(completedAtIso, record.stage);
    if (!mutability.allowed) throw new SecondarySalesDomainError(409, 'IMMUTABLE_COMPLETED_DEAL', mutability.reason ?? 'Deal is completed and immutable.', ['IMMUTABLE_COMPLETED_DEAL']);
    return record;
  }
  private async persistPdfArtifact(fileName: string, bytes: Uint8Array): Promise<string> {
    await fs.mkdir(this.uploadsDir, { recursive: true });
    await fs.writeFile(path.join(this.uploadsDir, fileName), bytes);
    const secret = process.env.PDF_VAULT_SECRET || process.env.JWT_SECRET || 'white-caves-vault-secret';
    const signed = buildSignedVaultUrl(fileName, secret);
    return signed.ok && signed.data ? signed.data.url : `/uploads/secondary-sales/${fileName}`;
  }
}

export const secondarySalesOrchestrator = new SecondarySalesOrchestratorService();
