/**
 * @file server/services/sales/trusteeDispatchPacket.fp.ts
 * @description Pure FP builder for info@sealra.com DLD Trustee dispatch packets and AEG-051 fail-closed allowlist DTO projector.
 * @compliance AEG-042 (< 350 lines, zero hardcoded values), AEG-046 (Pure FP), AEG-051
 */

import { FLOOR_6_SUPERVISORS } from '../../../shared/contracts/salesActivity.constants';
import type { SalesBusinessActivity } from '../../../shared/contracts/salesActivity.types';
import {
  DEFAULT_TRUSTEE_CENTER_NAME,
  STAGE_NUMBER_BY_STAGE,
  TRUSTEE_OFFICE_EMAIL,
} from '../../../shared/contracts/secondarySales.constants';
import type {
  DispatchStatus,
  PartyContactDetails,
  PdfDocumentEvidence,
  SecondarySaleChecklistDocs,
  SecondarySaleDealDto,
  SecondarySaleStage,
  Stage7FinanceSummary,
  TrusteeChecklistItemNumber,
  TrusteeDispatchManifestItem,
  TrusteeDispatchPacket,
  TrusteeGateEvaluation,
} from '../../../shared/contracts/secondarySales.types';
import { evaluateTrusteeTransferGate } from '../../../shared/domain/secondarySalesGate.fp';
import { evaluateStage7Clearance } from './secondarySalesFinance.fp';

export interface BuildTrusteeDispatchPacketInput {
  readonly packetId?: string;
  readonly dealNumber: string;
  readonly businessActivity: SalesBusinessActivity;
  readonly proposedAppointmentDateIso?: string | null;
  readonly appointmentLocked?: boolean;
  readonly trusteeCenterName?: string | null;
  readonly seller?: PartyContactDetails | null;
  readonly buyer?: PartyContactDetails | null;
  readonly checklistDocs: SecondarySaleChecklistDocs;
  readonly gateEvaluation: TrusteeGateEvaluation;
  readonly financeSummary: Stage7FinanceSummary;
  readonly generatedAtIso?: string;
}

export type BuildTrusteeDispatchPacketResult =
  | { readonly ok: true; readonly packet: TrusteeDispatchPacket }
  | {
      readonly ok: false;
      readonly code: string;
      readonly reason: string;
      readonly blockingErrors: readonly string[];
    };

export interface RawSecondarySaleDealRecord {
  readonly id: string;
  readonly dealNumber: string;
  readonly propertyId?: string | null;
  readonly leadId?: string | null;
  readonly title: string;
  readonly location: string;
  readonly businessActivity: SalesBusinessActivity;
  readonly supervisorCode?: string | null;
  readonly supervisorName?: string | null;
  readonly supervisorChain?: string | null;
  readonly stage: SecondarySaleStage;
  readonly salePriceAed: number;
  readonly commissionRatePct?: number | null;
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
  readonly proposedAppointmentDate?: Date | string | null;
  readonly appointmentLockedAt?: Date | string | null;
  readonly trusteeCenterName?: string | null;
  readonly trusteeRecipientEmail?: string | null;
  readonly dispatchStatus?: string | null;
  readonly dispatchPacketJson?: unknown;
  readonly dispatchedAt?: Date | string | null;
  readonly completedAt?: Date | string | null;
  readonly createdAt?: Date | string;
  readonly updatedAt?: Date | string;
}

function getDocForChecklistItem(
  itemNumber: TrusteeChecklistItemNumber,
  docs: SecondarySaleChecklistDocs,
): PdfDocumentEvidence | null | undefined {
  switch (itemNumber) {
    case 1:
      return docs.titleDeedPdf;
    case 2:
      return docs.developerNocPdf;
    case 3:
      return docs.contractFPdf;
    case 4:
      return docs.sellerMergedKycPdf;
    case 5:
      return docs.buyerMergedKycPdf;
    case 7:
      return docs.attestedPoaPdf;
    case 8:
      return docs.poaHolderMergedKycPdf;
    case 9:
      return docs.valuationReportPdf;
    default:
      return null;
  }
}

export function buildTrusteeDispatchPacket(
  input: BuildTrusteeDispatchPacketInput,
): BuildTrusteeDispatchPacketResult {
  if (input.businessActivity !== 'SECONDARY_RESALE') {
    return {
      ok: false,
      code: 'OFF_PLAN_PRIMARY_BYPASS',
      reason: 'Trustee dispatch packet is only built for SECONDARY_RESALE deals.',
      blockingErrors: [],
    };
  }

  const appointmentLocked = Boolean(input.appointmentLocked ?? input.gateEvaluation.appointmentLocked);
  if (
    !input.gateEvaluation.canEnterStage6 ||
    !appointmentLocked ||
    !input.proposedAppointmentDateIso ||
    !input.seller ||
    !input.buyer
  ) {
    return {
      ok: false,
      code: 'TRUSTEE_GATE_OR_APPOINTMENT_BLOCKED',
      reason: 'Cannot build Trustee dispatch packet until 1–9 checklist and appointment lock pass.',
      blockingErrors: input.gateEvaluation.blockingErrors,
    };
  }

  const generatedAtIso = input.generatedAtIso ?? new Date(0).toISOString();
  const trusteeSupervisor = FLOOR_6_SUPERVISORS.SECONDARY_RESALE;
  const centerName =
    typeof input.trusteeCenterName === 'string' && input.trusteeCenterName.trim().length > 0
      ? input.trusteeCenterName.trim()
      : DEFAULT_TRUSTEE_CENTER_NAME;

  const checklistManifest: TrusteeDispatchManifestItem[] = input.gateEvaluation.items.map(
    (item) => {
      const doc = getDocForChecklistItem(item.itemNumber, input.checklistDocs);
      return {
        itemNumber: item.itemNumber,
        label: item.label,
        status: item.status,
        ...(doc?.fileName ? { fileName: doc.fileName } : {}),
        ...(doc?.sha256 ? { sha256: doc.sha256 } : {}),
      };
    },
  );

  const packet: TrusteeDispatchPacket = {
    packetId: input.packetId ?? `PKT-${input.dealNumber}`,
    recipientEmail: TRUSTEE_OFFICE_EMAIL,
    subject: `DLD Registration Trustee Transfer Packet — ${input.dealNumber} (${input.proposedAppointmentDateIso})`,
    dealNumber: input.dealNumber,
    supervisorCode: trusteeSupervisor.supervisorCode as 'SUP-SM-06',
    supervisorName: trusteeSupervisor.supervisorName as 'Victoria Sterling',
    proposedAppointmentDateIso: input.proposedAppointmentDateIso,
    trusteeCenterName: centerName,
    seller: {
      fullName: input.seller.fullName,
      mobileE164: input.seller.mobileE164,
      email: input.seller.email,
    },
    buyer: {
      fullName: input.buyer.fullName,
      mobileE164: input.buyer.mobileE164,
      email: input.buyer.email,
    },
    checklistManifest,
    financeSummary: {
      salePriceAed: input.financeSummary.salePriceAed,
      grossCommissionAed: input.financeSummary.grossCommissionAed,
      vatAmountAed: input.financeSummary.vatAmountAed,
      totalCommissionWithVatAed: input.financeSummary.totalCommissionWithVatAed,
      vatCleared: input.financeSummary.vatCleared,
      commissionCleared: input.financeSummary.commissionCleared,
    },
    generatedAtIso,
  };

  return { ok: true, packet };
}

function toIsoOrNull(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString();
  }
  const trimmed = String(value).trim();
  return trimmed.length > 0 ? trimmed : null;
}

function parsePartyContact(raw: unknown): PartyContactDetails | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  if (
    typeof rec.fullName !== 'string' ||
    typeof rec.mobileE164 !== 'string' ||
    typeof rec.email !== 'string'
  ) {
    return null;
  }
  return {
    fullName: rec.fullName,
    mobileE164: rec.mobileE164,
    email: rec.email,
  };
}

function parseChecklistDocs(raw: unknown): SecondarySaleChecklistDocs {
  if (!raw || typeof raw !== 'object') return {};
  const rec = raw as Record<string, unknown>;
  return {
    titleDeedPdf: (rec.titleDeedPdf as PdfDocumentEvidence | null | undefined) ?? null,
    developerNocPdf: (rec.developerNocPdf as PdfDocumentEvidence | null | undefined) ?? null,
    contractFPdf: (rec.contractFPdf as PdfDocumentEvidence | null | undefined) ?? null,
    sellerMergedKycPdf:
      (rec.sellerMergedKycPdf as SecondarySaleChecklistDocs['sellerMergedKycPdf']) ?? null,
    buyerMergedKycPdf:
      (rec.buyerMergedKycPdf as SecondarySaleChecklistDocs['buyerMergedKycPdf']) ?? null,
    attestedPoaPdf: (rec.attestedPoaPdf as PdfDocumentEvidence | null | undefined) ?? null,
    poaHolderMergedKycPdf:
      (rec.poaHolderMergedKycPdf as SecondarySaleChecklistDocs['poaHolderMergedKycPdf']) ?? null,
    valuationReportPdf:
      (rec.valuationReportPdf as PdfDocumentEvidence | null | undefined) ?? null,
  };
}

function normalizeDispatchStatus(raw: string | null | undefined): DispatchStatus {
  if (raw === 'DISPATCHING' || raw === 'SENT' || raw === 'DEV_LOGGED' || raw === 'FAILED') {
    return raw;
  }
  return 'PENDING';
}

export function toSecondarySaleDealDto(record: RawSecondarySaleDealRecord): SecondarySaleDealDto {
  const supervisor = FLOOR_6_SUPERVISORS[record.businessActivity];
  const seller = parsePartyContact(record.sellerContactJson);
  const buyer = parsePartyContact(record.buyerContactJson);
  const poaHolder = parsePartyContact(record.poaHolderContactJson);
  const checklistDocs = parseChecklistDocs(record.checklistDocsJson);
  const proposedAppointmentDateIso = toIsoOrNull(record.proposedAppointmentDate);
  const appointmentLockedAtIso = toIsoOrNull(record.appointmentLockedAt);

  const financeSummary = evaluateStage7Clearance({
    salePriceAed: record.salePriceAed,
    commissionRatePct: record.commissionRatePct ?? undefined,
    vatInvoiceNumber: record.vatInvoiceNumber,
    vatCleared: record.vatCleared,
    commissionCleared: record.commissionCleared,
  });

  const gateEvaluation = evaluateTrusteeTransferGate({
    businessActivity: record.businessActivity,
    titleDeedPdf: checklistDocs.titleDeedPdf,
    developerNocPdf: checklistDocs.developerNocPdf,
    contractFPdf: checklistDocs.contractFPdf,
    contractFActivatedInDubaiRest: Boolean(record.contractFActivated),
    sellerMergedKycPdf: checklistDocs.sellerMergedKycPdf,
    buyerMergedKycPdf: checklistDocs.buyerMergedKycPdf,
    seller,
    buyer,
    hasPowerOfAttorney: Boolean(record.hasPowerOfAttorney),
    poaAttested: Boolean(record.poaAttested),
    attestedPoaPdf: checklistDocs.attestedPoaPdf,
    poaHolderMergedKycPdf: checklistDocs.poaHolderMergedKycPdf,
    requiresValuationReport: Boolean(record.requiresValuationReport),
    valuationReportPdf: checklistDocs.valuationReportPdf,
    proposedAppointmentDateIso,
    appointmentLocked: Boolean(appointmentLockedAtIso),
    vatInvoiceIssued: Boolean(financeSummary.vatInvoiceNumber),
    vatCleared: financeSummary.vatCleared,
    commissionCleared: financeSummary.commissionCleared,
  });

  const dispatchPacket =
    record.dispatchPacketJson && typeof record.dispatchPacketJson === 'object'
      ? (record.dispatchPacketJson as TrusteeDispatchPacket)
      : null;

  return {
    id: record.id,
    dealNumber: record.dealNumber,
    propertyId: record.propertyId ?? null,
    leadId: record.leadId ?? null,
    title: record.title,
    location: record.location,
    businessActivity: record.businessActivity,
    supervisorCode: (record.supervisorCode ?? supervisor.supervisorCode) as
      | 'SUP-OP-06'
      | 'SUP-SM-06',
    supervisorName: record.supervisorName ?? supervisor.supervisorName,
    supervisorChain:
      record.supervisorChain ??
      `MD-01 -> AI Zoe (COO) -> AI Clara (DIR-05) -> ${supervisor.divisionCode} -> ${supervisor.supervisorCode} (${supervisor.supervisorName})`,
    stage: record.stage,
    stageNumber: STAGE_NUMBER_BY_STAGE[record.stage],
    salePriceAed: financeSummary.salePriceAed,
    commissionRatePct: financeSummary.commissionRatePct,
    commissionAmountAed: financeSummary.grossCommissionAed,
    vatAmountAed: financeSummary.vatAmountAed,
    totalCommissionWithVatAed: financeSummary.totalCommissionWithVatAed,
    vatInvoiceNumber: financeSummary.vatInvoiceNumber,
    vatCleared: financeSummary.vatCleared,
    commissionCleared: financeSummary.commissionCleared,
    hasPowerOfAttorney: Boolean(record.hasPowerOfAttorney),
    poaAttested: Boolean(record.poaAttested),
    requiresValuationReport: Boolean(record.requiresValuationReport),
    contractFActivated: Boolean(record.contractFActivated),
    contractFReference: record.contractFReference ?? null,
    seller,
    buyer,
    poaHolder,
    checklistDocs,
    proposedAppointmentDateIso,
    appointmentLockedAtIso,
    trusteeCenterName: record.trusteeCenterName ?? null,
    trusteeRecipientEmail: record.trusteeRecipientEmail ?? TRUSTEE_OFFICE_EMAIL,
    dispatchStatus: normalizeDispatchStatus(record.dispatchStatus),
    dispatchPacket,
    dispatchedAtIso: toIsoOrNull(record.dispatchedAt),
    completedAtIso: toIsoOrNull(record.completedAt),
    createdAtIso: toIsoOrNull(record.createdAt) ?? new Date(0).toISOString(),
    updatedAtIso: toIsoOrNull(record.updatedAt) ?? new Date(0).toISOString(),
    gateEvaluation,
    financeSummary,
  };
}
