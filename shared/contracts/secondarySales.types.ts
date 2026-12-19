/**
 * @file shared/contracts/secondarySales.types.ts
 * @description Canonical contracts for Secondary Sales 8-stage pipeline, 1–9 DLD Trustee gate, KYC merger, Stage 7 VAT, and info@sealra.com dispatch.
 * @compliance AEG-042 (< 350 lines), AEG-046 (Pure Types), AEG-051, TURING-ECOSYSTEM-SYNC-016
 */

import type { SalesBusinessActivity } from './salesActivity.types';

export type SecondarySaleStage =
  | 'LEAD_QUALIFIED'
  | 'VIEWING_AND_OFFER_NEGOTIATION'
  | 'FORM_A_B_AND_CONTRACT_F_MOU'
  | 'KYC_AML_AND_SECURITY_DEPOSIT'
  | 'DEVELOPER_NOC_AND_CLEARANCES'
  | 'TRUSTEE_TRANSFER_APPOINTMENT_GATE'
  | 'FINANCE_VAT_AND_COMMISSION_CLEARANCE'
  | 'DLD_TRUSTEE_TRANSFER_COMPLETED';

export interface SecondarySaleStageMetadata {
  readonly stage: SecondarySaleStage;
  readonly stageNumber: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
  readonly label: string;
  readonly description: string;
}

export type TrusteeChecklistItemNumber = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;

export type TrusteeChecklistItemKey =
  | 'TITLE_DEED_PDF'
  | 'DEVELOPER_NOC_PDF'
  | 'ACTIVATED_CONTRACT_F_PDF'
  | 'SELLER_MERGED_KYC_PDF'
  | 'BUYER_MERGED_KYC_PDF'
  | 'PARTIES_E164_MOBILE_AND_EMAIL'
  | 'CONDITIONAL_ATTESTED_POA_PDF'
  | 'CONDITIONAL_POA_HOLDER_MERGED_KYC_PDF'
  | 'CONDITIONAL_VALUATION_REPORT_PDF';

export interface TrusteeChecklistItemDefinition {
  readonly itemNumber: TrusteeChecklistItemNumber;
  readonly key: TrusteeChecklistItemKey;
  readonly label: string;
  readonly conditional: boolean;
  readonly requiresPdfOnly: boolean;
  readonly requiresMergedKyc: boolean;
}

export type ChecklistItemStatus = 'PASSED' | 'FAILED' | 'SKIPPED_OPTIONAL';

export type DispatchStatus = 'PENDING' | 'DISPATCHING' | 'SENT' | 'DEV_LOGGED' | 'FAILED';

export type KycPartyRole = 'SELLER' | 'BUYER' | 'POA_HOLDER';

export interface PdfDocumentEvidence {
  readonly fileName: string;
  readonly mimeType: string;
  readonly byteLength?: number;
  readonly magicHeader: string;
  readonly sha256?: string;
  readonly pageCount?: number;
  readonly subjectMetadata?: string;
  readonly url?: string;
  readonly uploadedAtIso?: string;
}

export interface MergedKycPdfEvidence extends PdfDocumentEvidence {
  readonly isSingleMergedPdf: boolean;
  readonly containsPassport: boolean;
  readonly containsEmiratesId: boolean;
}

export interface PartyContactDetails {
  readonly fullName: string;
  readonly mobileE164: string;
  readonly email: string;
}

export interface SecondarySaleChecklistDocs {
  readonly titleDeedPdf?: PdfDocumentEvidence | null;
  readonly developerNocPdf?: PdfDocumentEvidence | null;
  readonly contractFPdf?: PdfDocumentEvidence | null;
  readonly sellerMergedKycPdf?: MergedKycPdfEvidence | null;
  readonly buyerMergedKycPdf?: MergedKycPdfEvidence | null;
  readonly attestedPoaPdf?: PdfDocumentEvidence | null;
  readonly poaHolderMergedKycPdf?: MergedKycPdfEvidence | null;
  readonly valuationReportPdf?: PdfDocumentEvidence | null;
}

export interface TrusteeGateInput {
  readonly businessActivity: SalesBusinessActivity;
  readonly titleDeedPdf?: PdfDocumentEvidence | null;
  readonly developerNocPdf?: PdfDocumentEvidence | null;
  readonly contractFPdf?: PdfDocumentEvidence | null;
  readonly contractFActivatedInDubaiRest?: boolean;
  readonly sellerMergedKycPdf?: MergedKycPdfEvidence | null;
  readonly buyerMergedKycPdf?: MergedKycPdfEvidence | null;
  readonly seller?: PartyContactDetails | null;
  readonly buyer?: PartyContactDetails | null;
  readonly hasPowerOfAttorney?: boolean;
  readonly poaAttested?: boolean;
  readonly attestedPoaPdf?: PdfDocumentEvidence | null;
  readonly poaHolderMergedKycPdf?: MergedKycPdfEvidence | null;
  readonly requiresValuationReport?: boolean;
  readonly valuationReportPdf?: PdfDocumentEvidence | null;
  readonly proposedAppointmentDateIso?: string | null;
  readonly appointmentLocked?: boolean;
  readonly vatInvoiceIssued?: boolean;
  readonly vatCleared?: boolean;
  readonly commissionCleared?: boolean;
}

export interface TrusteeChecklistItemResult {
  readonly itemNumber: TrusteeChecklistItemNumber;
  readonly key: TrusteeChecklistItemKey;
  readonly label: string;
  readonly status: ChecklistItemStatus;
  readonly required: boolean;
  readonly reasonCode?: string;
  readonly message: string;
}

export interface TrusteeGateEvaluation {
  readonly businessActivity: SalesBusinessActivity;
  readonly trusteeGateBypassed: boolean;
  readonly passedCount: number;
  readonly failedCount: number;
  readonly skippedCount: number;
  readonly hasValidAppointmentDate: boolean;
  readonly appointmentLocked: boolean;
  readonly canScheduleTrustee: boolean;
  readonly canEnterStage6: boolean;
  readonly canClearStage7: boolean;
  readonly canEnterStage8: boolean;
  readonly items: readonly TrusteeChecklistItemResult[];
  readonly blockingErrors: readonly string[];
}

export interface Stage7FinanceSummary {
  readonly salePriceAed: number;
  readonly commissionRatePct: number;
  readonly grossCommissionAed: number;
  readonly vatRatePct: number;
  readonly vatAmountAed: number;
  readonly totalCommissionWithVatAed: number;
  readonly vatInvoiceNumber: string | null;
  readonly vatCleared: boolean;
  readonly commissionCleared: boolean;
  readonly canClearStage7: boolean;
  readonly blockingErrors: readonly string[];
}

export interface TrusteeDispatchManifestItem {
  readonly itemNumber: TrusteeChecklistItemNumber;
  readonly label: string;
  readonly status: ChecklistItemStatus;
  readonly fileName?: string;
  readonly sha256?: string;
}

export interface TrusteeDispatchPacketFinanceSummary {
  readonly salePriceAed: number;
  readonly grossCommissionAed: number;
  readonly vatAmountAed: number;
  readonly totalCommissionWithVatAed: number;
  readonly vatCleared: boolean;
  readonly commissionCleared: boolean;
}

export interface TrusteeDispatchPacket {
  readonly packetId: string;
  readonly recipientEmail: 'info@sealra.com';
  readonly subject: string;
  readonly dealNumber: string;
  readonly supervisorCode: 'SUP-SM-06';
  readonly supervisorName: 'Victoria Sterling';
  readonly proposedAppointmentDateIso: string;
  readonly trusteeCenterName: string;
  readonly seller: PartyContactDetails;
  readonly buyer: PartyContactDetails;
  readonly checklistManifest: readonly TrusteeDispatchManifestItem[];
  readonly financeSummary: TrusteeDispatchPacketFinanceSummary;
  readonly generatedAtIso: string;
}

export interface KycScanInput {
  readonly bytes: Uint8Array;
  readonly mimeType: 'application/pdf' | 'image/png' | 'image/jpeg' | 'image/jpg';
  readonly fileName: string;
}

export interface MergedKycPdfResult {
  readonly pdfBytes: Uint8Array;
  readonly pageCount: number;
  readonly fileName: string;
  readonly sha256: string;
  readonly evidence: MergedKycPdfEvidence;
}

export interface SecondarySaleDealDto {
  readonly id: string;
  readonly dealNumber: string;
  readonly propertyId: string | null;
  readonly leadId: string | null;
  readonly title: string;
  readonly location: string;
  readonly businessActivity: SalesBusinessActivity;
  readonly supervisorCode: 'SUP-OP-06' | 'SUP-SM-06';
  readonly supervisorName: string;
  readonly supervisorChain: string;
  readonly stage: SecondarySaleStage;
  readonly stageNumber: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
  readonly salePriceAed: number;
  readonly commissionRatePct: number;
  readonly commissionAmountAed: number;
  readonly vatAmountAed: number;
  readonly totalCommissionWithVatAed: number;
  readonly vatInvoiceNumber: string | null;
  readonly vatCleared: boolean;
  readonly commissionCleared: boolean;
  readonly hasPowerOfAttorney: boolean;
  readonly poaAttested: boolean;
  readonly requiresValuationReport: boolean;
  readonly contractFActivated: boolean;
  readonly contractFReference: string | null;
  readonly seller: PartyContactDetails | null;
  readonly buyer: PartyContactDetails | null;
  readonly poaHolder: PartyContactDetails | null;
  readonly checklistDocs: SecondarySaleChecklistDocs;
  readonly proposedAppointmentDateIso: string | null;
  readonly appointmentLockedAtIso: string | null;
  readonly trusteeCenterName: string | null;
  readonly trusteeRecipientEmail: string;
  readonly dispatchStatus: DispatchStatus;
  readonly dispatchPacket: TrusteeDispatchPacket | null;
  readonly dispatchedAtIso: string | null;
  readonly completedAtIso: string | null;
  readonly createdAtIso: string;
  readonly updatedAtIso: string;
  readonly gateEvaluation: TrusteeGateEvaluation;
  readonly financeSummary: Stage7FinanceSummary;
}
