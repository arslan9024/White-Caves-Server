/**
 * @file server/services/dld/kycPdfMerger.fp.ts
 * @description Pure FP magic-byte inspectors, MIME validators, and merged-KYC metadata validators.
 * @compliance AEG-042 (< 350 lines, zero hardcoded values), AEG-046 (Pure FP)
 */

import {
  JPEG_MAGIC_HEX,
  KYC_PDF_METADATA,
  MAX_UPLOAD_BYTES,
  PDF_MAGIC_HEADER,
  PDF_MIME_TYPE,
  PNG_MAGIC_HEX,
  SUPPORTED_KYC_MIME_TYPES,
} from '../../../shared/contracts/secondarySales.constants';
import type {
  KycPartyRole,
  KycScanInput,
  PdfDocumentEvidence,
} from '../../../shared/contracts/secondarySales.types';

export type SupportedKycFormat = 'PDF' | 'PNG' | 'JPEG';

export class KycPdfMergeError extends Error {
  readonly statusCode = 400 as const;
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'KycPdfMergeError';
    this.code = code;
  }
}

export function isPdfMagicBytes(bytes: Uint8Array): boolean {
  if (bytes.length < PDF_MAGIC_HEADER.length) return false;
  const header = Buffer.from(bytes.subarray(0, PDF_MAGIC_HEADER.length)).toString('ascii');
  return header === PDF_MAGIC_HEADER;
}

export function isPngMagicBytes(bytes: Uint8Array): boolean {
  if (bytes.length < 4) return false;
  const hex = Buffer.from(bytes.subarray(0, 4)).toString('hex').toLowerCase();
  return hex === PNG_MAGIC_HEX;
}

export function isJpegMagicBytes(bytes: Uint8Array): boolean {
  if (bytes.length < 3) return false;
  const hex = Buffer.from(bytes.subarray(0, 3)).toString('hex').toLowerCase();
  return hex === JPEG_MAGIC_HEX;
}

export function inspectMagicHeader(bytes: Uint8Array): string {
  if (isPdfMagicBytes(bytes)) return PDF_MAGIC_HEADER;
  if (isPngMagicBytes(bytes)) return 'PNG';
  if (isJpegMagicBytes(bytes)) return 'JPEG';
  return 'UNKNOWN';
}

export function validateKycScanInput(
  input: KycScanInput | null | undefined,
  label: string,
): SupportedKycFormat {
  if (!input || !(input.bytes instanceof Uint8Array) || input.bytes.byteLength === 0) {
    throw new KycPdfMergeError(
      'EMPTY_KYC_SCAN',
      `${label} file is missing or empty.`,
    );
  }

  if (input.bytes.byteLength > MAX_UPLOAD_BYTES) {
    throw new KycPdfMergeError(
      'KYC_FILE_TOO_LARGE',
      `${label} exceeds the ${MAX_UPLOAD_BYTES} byte upload limit.`,
    );
  }

  const normalizedMime = String(input.mimeType ?? '').trim().toLowerCase();
  if (
    !SUPPORTED_KYC_MIME_TYPES.includes(
      normalizedMime as (typeof SUPPORTED_KYC_MIME_TYPES)[number],
    )
  ) {
    throw new KycPdfMergeError(
      'UNSUPPORTED_KYC_MIME',
      `${label} must be PDF, PNG, or JPEG (received ${normalizedMime || 'unknown'}).`,
    );
  }

  if (normalizedMime === PDF_MIME_TYPE) {
    if (!isPdfMagicBytes(input.bytes)) {
      throw new KycPdfMergeError(
        'INVALID_PDF_MAGIC_BYTES',
        `${label} declared application/pdf but lacks valid %PDF- magic bytes.`,
      );
    }
    return 'PDF';
  }

  if (normalizedMime === 'image/png') {
    if (!isPngMagicBytes(input.bytes)) {
      throw new KycPdfMergeError(
        'INVALID_PNG_MAGIC_BYTES',
        `${label} declared image/png but lacks valid PNG magic bytes.`,
      );
    }
    return 'PNG';
  }

  if (!isJpegMagicBytes(input.bytes)) {
    throw new KycPdfMergeError(
      'INVALID_JPEG_MAGIC_BYTES',
      `${label} declared JPEG but lacks valid JPEG magic bytes.`,
    );
  }
  return 'JPEG';
}

export function validatePdfUploadBytes(
  bytes: Uint8Array,
  fileName: string,
  mimeType: string,
): void {
  if (!(bytes instanceof Uint8Array) || bytes.byteLength === 0) {
    throw new KycPdfMergeError('EMPTY_PDF_UPLOAD', 'Uploaded PDF file is empty.');
  }
  if (bytes.byteLength > MAX_UPLOAD_BYTES) {
    throw new KycPdfMergeError(
      'PDF_UPLOAD_TOO_LARGE',
      `Uploaded PDF exceeds ${MAX_UPLOAD_BYTES} byte limit.`,
    );
  }
  const lowerName = fileName.trim().toLowerCase();
  const lowerMime = mimeType.trim().toLowerCase();
  if (!lowerName.endsWith('.pdf') || lowerMime !== PDF_MIME_TYPE || !isPdfMagicBytes(bytes)) {
    throw new KycPdfMergeError(
      'PDF_ONLY_REQUIRED',
      'Only valid PDF files (.pdf, application/pdf, %PDF- header) are accepted.',
    );
  }
}

export function isValidDirectMergedKycPdf(
  evidence: Pick<PdfDocumentEvidence, 'pageCount' | 'subjectMetadata'>,
): boolean {
  const hasMultiPage = typeof evidence.pageCount === 'number' && evidence.pageCount >= 2;
  const hasMergedSubject = evidence.subjectMetadata === KYC_PDF_METADATA.SUBJECT;
  return hasMultiPage || hasMergedSubject;
}

export function buildMergedKycFileName(partyRole: KycPartyRole, dealNumber?: string): string {
  const roleSlug = partyRole.toLowerCase();
  const safeDeal =
    typeof dealNumber === 'string' && dealNumber.trim().length > 0
      ? dealNumber.trim().replace(/[^a-zA-Z0-9_-]/g, '_')
      : 'deal';
  return `${safeDeal}_${roleSlug}_merged_kyc.pdf`;
}
