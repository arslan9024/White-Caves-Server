/**
 * @file server/services/sales/secondarySalesOrchestrator.types.ts
 * @description Types, domain error, and lookup constants for SecondarySalesOrchestratorService.
 * @compliance AEG-042 (< 350 lines, 12-Way separation)
 */

import type {
  KycPartyRole,
  PartyContactDetails,
  SecondarySaleChecklistDocs,
  Stage7FinanceSummary,
  TrusteeGateEvaluation,
} from '../../../shared/contracts/secondarySales.types';
import type { KycPdfMergerService } from '../dld/kycPdfMerger.service';
import type { EmailOptions, EmailResult } from '../emailService.js';
import type { SecondarySaleRepositoryService } from './secondarySaleRepository.service';

export class SecondarySalesDomainError extends Error {
  constructor(
    readonly statusCode: 400 | 404 | 409 | 422,
    readonly code: string,
    message: string,
    readonly blockingErrors: readonly string[] = [],
    readonly gateEvaluation?: TrusteeGateEvaluation,
    readonly financeSummary?: Stage7FinanceSummary,
  ) {
    super(message);
    this.name = 'SecondarySalesDomainError';
  }
}

export interface CreateDealRequest {
  readonly title: string;
  readonly location: string;
  readonly businessActivity?: string;
  readonly salePriceAed: number;
  readonly commissionRatePct?: number;
  readonly propertyId?: string | null;
  readonly leadId?: string | null;
  readonly seller?: PartyContactDetails | null;
  readonly buyer?: PartyContactDetails | null;
  readonly hasPowerOfAttorney?: boolean;
  readonly requiresValuationReport?: boolean;
}

export interface ChecklistPatchRequest {
  readonly seller?: PartyContactDetails | null;
  readonly buyer?: PartyContactDetails | null;
  readonly poaHolder?: PartyContactDetails | null;
  readonly hasPowerOfAttorney?: boolean;
  readonly poaAttested?: boolean;
  readonly requiresValuationReport?: boolean;
  readonly contractFActivated?: boolean;
  readonly contractFReference?: string | null;
  readonly proposedAppointmentDateIso?: string | null;
  readonly trusteeCenterName?: string | null;
  readonly [key: string]: unknown;
}

export interface UploadedBinaryFile {
  readonly originalname: string;
  readonly mimetype: string;
  readonly buffer: Uint8Array;
}

export interface ClearFinanceRequest {
  readonly commissionRatePct?: number;
  readonly vatInvoiceNumber?: string | null;
  readonly vatCleared?: boolean;
  readonly commissionCleared?: boolean;
}

export interface ScheduleTrusteeRequest {
  readonly proposedAppointmentDateIso?: string;
  readonly trusteeCenterName?: string;
}

export interface OrchestratorDependencies {
  readonly repository?: SecondarySaleRepositoryService;
  readonly kycMerger?: KycPdfMergerService;
  readonly sendEmailFn?: (options: EmailOptions) => Promise<EmailResult>;
  readonly uploadsDir?: string;
}

export const DOC_FIELD_BY_ITEM: Readonly<Record<number, keyof SecondarySaleChecklistDocs>> = {
  1: 'titleDeedPdf',
  2: 'developerNocPdf',
  3: 'contractFPdf',
  4: 'sellerMergedKycPdf',
  5: 'buyerMergedKycPdf',
  7: 'attestedPoaPdf',
  8: 'poaHolderMergedKycPdf',
  9: 'valuationReportPdf',
};

export const MERGED_KYC_ITEMS = new Set<number>([4, 5, 8]);

export const DOC_FIELD_BY_ROLE: Readonly<Record<KycPartyRole, keyof SecondarySaleChecklistDocs>> = {
  SELLER: 'sellerMergedKycPdf',
  BUYER: 'buyerMergedKycPdf',
  POA_HOLDER: 'poaHolderMergedKycPdf',
};

export const CLAIMABLE_DISPATCH_STATUSES = ['PENDING', 'FAILED'] as const;
