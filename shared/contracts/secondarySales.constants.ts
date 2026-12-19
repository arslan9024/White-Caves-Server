/**
 * @file shared/contracts/secondarySales.constants.ts
 * @description Single Source of Truth constants for Secondary Sales 8-stage pipeline, 1–9 DLD Trustee gate, KYC merger, VAT, and API routes.
 * @compliance AEG-042 (< 350 lines, zero hardcoded values), TURING-ECOSYSTEM-SYNC-016
 */

import type {
  SecondarySaleStage,
  SecondarySaleStageMetadata,
  TrusteeChecklistItemDefinition,
} from './secondarySales.types';

export const TRUSTEE_OFFICE_EMAIL = 'info@sealra.com' as const;
export const DEFAULT_TRUSTEE_CENTER_NAME = 'Sealra DLD Registration Trustee Office' as const;

export const SECONDARY_SALES_STAGES: readonly SecondarySaleStageMetadata[] = [
  {
    stage: 'LEAD_QUALIFIED',
    stageNumber: 1,
    label: 'Lead Qualified & Mandate Intake',
    description: 'Initial intake and classification into OFF_PLAN_PRIMARY or SECONDARY_RESALE.',
  },
  {
    stage: 'VIEWING_AND_OFFER_NEGOTIATION',
    stageNumber: 2,
    label: 'Viewing & Offer Negotiation',
    description: 'Property viewings completed and commercial sale price terms negotiated.',
  },
  {
    stage: 'FORM_A_B_AND_CONTRACT_F_MOU',
    stageNumber: 3,
    label: 'RERA Forms A/B & Contract F (MOU)',
    description: 'RERA Forms A & B executed and Contract F (MOU) prepared in Dubai REST.',
  },
  {
    stage: 'KYC_AML_AND_SECURITY_DEPOSIT',
    stageNumber: 4,
    label: 'KYC, AML & 10% Security Deposit',
    description: 'Merged Passport + Emirates ID KYC packages, AML screening, and 10% deposit.',
  },
  {
    stage: 'DEVELOPER_NOC_AND_CLEARANCES',
    stageNumber: 5,
    label: 'Developer NOC & Clearances',
    description: 'Developer No Objection Certificate and service charge clearances obtained.',
  },
  {
    stage: 'TRUSTEE_TRANSFER_APPOINTMENT_GATE',
    stageNumber: 6,
    label: '1–9 DLD Trustee Transfer Gate',
    description: 'All 9 DLD Trustee requirements verified, appointment locked, packet dispatched.',
  },
  {
    stage: 'FINANCE_VAT_AND_COMMISSION_CLEARANCE',
    stageNumber: 7,
    label: '5% VAT & Commission Clearance',
    description: '5% UAE FTA VAT invoice issued and brokerage commission funds cleared.',
  },
  {
    stage: 'DLD_TRUSTEE_TRANSFER_COMPLETED',
    stageNumber: 8,
    label: 'DLD Trustee Transfer Completed',
    description: 'Title Deed issued at DLD Registration Trustee and deal permanently locked.',
  },
] as const;

export const STAGE_NUMBER_BY_STAGE: Readonly<Record<SecondarySaleStage, 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8>> = {
  LEAD_QUALIFIED: 1,
  VIEWING_AND_OFFER_NEGOTIATION: 2,
  FORM_A_B_AND_CONTRACT_F_MOU: 3,
  KYC_AML_AND_SECURITY_DEPOSIT: 4,
  DEVELOPER_NOC_AND_CLEARANCES: 5,
  TRUSTEE_TRANSFER_APPOINTMENT_GATE: 6,
  FINANCE_VAT_AND_COMMISSION_CLEARANCE: 7,
  DLD_TRUSTEE_TRANSFER_COMPLETED: 8,
} as const;

export const TRUSTEE_CHECKLIST_ITEMS: readonly TrusteeChecklistItemDefinition[] = [
  {
    itemNumber: 1,
    key: 'TITLE_DEED_PDF',
    label: 'Title Deed PDF',
    conditional: false,
    requiresPdfOnly: true,
    requiresMergedKyc: false,
  },
  {
    itemNumber: 2,
    key: 'DEVELOPER_NOC_PDF',
    label: 'Developer NOC PDF',
    conditional: false,
    requiresPdfOnly: true,
    requiresMergedKyc: false,
  },
  {
    itemNumber: 3,
    key: 'ACTIVATED_CONTRACT_F_PDF',
    label: 'Activated Contract F PDF in Dubai REST',
    conditional: false,
    requiresPdfOnly: true,
    requiresMergedKyc: false,
  },
  {
    itemNumber: 4,
    key: 'SELLER_MERGED_KYC_PDF',
    label: 'Seller Merged Passport + Emirates ID PDF',
    conditional: false,
    requiresPdfOnly: true,
    requiresMergedKyc: true,
  },
  {
    itemNumber: 5,
    key: 'BUYER_MERGED_KYC_PDF',
    label: 'Buyer Merged Passport + Emirates ID PDF',
    conditional: false,
    requiresPdfOnly: true,
    requiresMergedKyc: true,
  },
  {
    itemNumber: 6,
    key: 'PARTIES_E164_MOBILE_AND_EMAIL',
    label: 'Seller & Buyer E.164 Mobile & Email',
    conditional: false,
    requiresPdfOnly: false,
    requiresMergedKyc: false,
  },
  {
    itemNumber: 7,
    key: 'CONDITIONAL_ATTESTED_POA_PDF',
    label: 'Conditional Attested POA PDF',
    conditional: true,
    requiresPdfOnly: true,
    requiresMergedKyc: false,
  },
  {
    itemNumber: 8,
    key: 'CONDITIONAL_POA_HOLDER_MERGED_KYC_PDF',
    label: 'Conditional POA Holder Merged Passport + Emirates ID PDF',
    conditional: true,
    requiresPdfOnly: true,
    requiresMergedKyc: true,
  },
  {
    itemNumber: 9,
    key: 'CONDITIONAL_VALUATION_REPORT_PDF',
    label: 'Conditional Valuation Report PDF',
    conditional: true,
    requiresPdfOnly: true,
    requiresMergedKyc: false,
  },
] as const;

export const E164_REGEX = /^\+[1-9]\d{6,14}$/;
export const UAE_LANDLINE_E164_PREFIXES = ['+9712', '+9713', '+9714', '+9716', '+9717', '+9719'] as const;
export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export const PDF_MAGIC_HEADER = '%PDF-' as const;
export const PDF_MIME_TYPE = 'application/pdf' as const;
export const PNG_MAGIC_HEX = '89504e47' as const;
export const JPEG_MAGIC_HEX = 'ffd8ff' as const;

export const SUPPORTED_KYC_MIME_TYPES = [
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/jpg',
] as const;

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

export const A4_PAGE_SIZE = {
  WIDTH: 595.28,
  HEIGHT: 841.89,
  MARGIN: 36,
} as const;

export const KYC_PDF_METADATA = {
  SUBJECT: 'WHITE_CAVES_KYC_MERGED_PASSPORT_EID',
  TITLE_PREFIX: 'White Caves Merged KYC',
  CREATOR: 'White Caves DLD KYC Merger',
  KEYWORDS: ['KYC', 'Passport', 'Emirates ID', 'DLD Trustee'] as const,
} as const;

export const DEFAULT_COMMISSION_RATE_PCT = 2 as const;
export const UAE_VAT_RATE_PCT = 5 as const;

export const CLIENT_SPOOFED_EVIDENCE_FIELDS = [
  'magicHeader',
  'sha256',
  'byteLength',
  'pageCount',
  'subjectMetadata',
  'isSingleMergedPdf',
  'containsPassport',
  'containsEmiratesId',
  'url',
  'uploadedAtIso',
] as const;

export const SECONDARY_SALES_API_ROUTES = {
  LEGACY_BASE: '/api/secondary-sales',
  DEALS_BASE: '/api/secondary-sales/deals',
  DEAL_DETAIL: (dealId: string) => `/api/secondary-sales/deals/${dealId}`,
  CHECKLIST_PATCH: (dealId: string) => `/api/secondary-sales/deals/${dealId}/checklist`,
  CHECKLIST_UPLOAD: (dealId: string, itemNumber: number) =>
    `/api/secondary-sales/deals/${dealId}/checklist/${itemNumber}/upload`,
  KYC_MERGE: (dealId: string) => `/api/secondary-sales/deals/${dealId}/kyc-merge`,
  CLEAR_FINANCE: (dealId: string) => `/api/secondary-sales/deals/${dealId}/clear-finance`,
  SCHEDULE_TRUSTEE: (dealId: string) => `/api/secondary-sales/deals/${dealId}/schedule-trustee`,
  TRANSITION: (dealId: string) => `/api/secondary-sales/deals/${dealId}/transition`,
} as const;
