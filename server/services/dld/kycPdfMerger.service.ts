/**
 * @file server/services/dld/kycPdfMerger.service.ts
 * @description OOP service (AEG-046) using pdf-lib to merge Passport & Emirates ID scans into a single compliant PDF.
 * @compliance AEG-042 (< 350 lines, zero hardcoded values), AEG-046 (OOP Service)
 */

import { createHash } from 'node:crypto';
import { PDFDocument } from 'pdf-lib';
import {
  A4_PAGE_SIZE,
  KYC_PDF_METADATA,
  PDF_MAGIC_HEADER,
  PDF_MIME_TYPE,
} from '../../../shared/contracts/secondarySales.constants';
import type {
  KycPartyRole,
  KycScanInput,
  MergedKycPdfEvidence,
  MergedKycPdfResult,
} from '../../../shared/contracts/secondarySales.types';
import {
  buildMergedKycFileName,
import { KycPdfMergeError } from './kycPdfMerger.types';
  type SupportedKycFormat,
  validateKycScanInput,
} from './kycPdfMerger.fp';

export interface MergePassportAndEmiratesIdRequest {
  readonly passportScan: KycScanInput;
  readonly emiratesIdScan: KycScanInput;
  readonly partyRole: KycPartyRole;
  readonly dealNumber?: string;
  readonly nowIso?: string;
}

export class KycPdfMergerService {
  async mergePassportAndEmiratesId(
    request: MergePassportAndEmiratesIdRequest,
  ): Promise<MergedKycPdfResult> {
    const passportFormat = validateKycScanInput(request.passportScan, 'Passport scan');
    const emiratesIdFormat = validateKycScanInput(request.emiratesIdScan, 'Emirates ID scan');

    try {
      const mergedDoc = await PDFDocument.create();

      await this.appendScan(mergedDoc, request.passportScan, passportFormat, 'Passport scan');
      await this.appendScan(
        mergedDoc,
        request.emiratesIdScan,
        emiratesIdFormat,
        'Emirates ID scan',
      );

      const fileName = buildMergedKycFileName(request.partyRole, request.dealNumber);
      mergedDoc.setTitle(`${KYC_PDF_METADATA.TITLE_PREFIX} (${request.partyRole})`);
      mergedDoc.setSubject(KYC_PDF_METADATA.SUBJECT);
      mergedDoc.setCreator(KYC_PDF_METADATA.CREATOR);
      mergedDoc.setKeywords([...KYC_PDF_METADATA.KEYWORDS]);

      const pdfBytes = await mergedDoc.save();
      const pageCount = mergedDoc.getPageCount();
      const sha256 = createHash('sha256').update(pdfBytes).digest('hex');
      const uploadedAtIso = request.nowIso ?? new Date().toISOString();

      const evidence: MergedKycPdfEvidence = {
        fileName,
        mimeType: PDF_MIME_TYPE,
        byteLength: pdfBytes.byteLength,
        magicHeader: PDF_MAGIC_HEADER,
        sha256,
        pageCount,
        subjectMetadata: KYC_PDF_METADATA.SUBJECT,
        uploadedAtIso,
        isSingleMergedPdf: true,
        containsPassport: true,
        containsEmiratesId: true,
      };

      return {
        pdfBytes,
        pageCount,
        fileName,
        sha256,
        evidence,
      };
    } catch (error) {
      if (error instanceof KycPdfMergeError) {
        throw error;
      }
      const message = error instanceof Error ? error.message : String(error);
      throw new KycPdfMergeError(
        'CORRUPT_OR_ENCRYPTED_KYC_INPUT',
        `Unable to merge Passport and Emirates ID scans into PDF: ${message}`,
      );
    }
  }

  private async appendScan(
    targetDoc: PDFDocument,
    scan: KycScanInput,
    format: SupportedKycFormat,
    label: string,
  ): Promise<void> {
    // Normalize pooled Node Buffer slices (e.g. multer.memoryStorage byteOffset > 0) to zero-offset Uint8Array
    // so pdf-lib's DataView-based parsers (JpegEmbedder/PngEmbedder/PDFDocument.load) read exact image/PDF bytes.
    const normalizedBytes = Uint8Array.from(scan.bytes);

    if (format === 'PDF') {
      const sourceDoc = await PDFDocument.load(normalizedBytes);
      const pageIndices = sourceDoc.getPageIndices();
      if (pageIndices.length === 0) {
        throw new KycPdfMergeError(
          'EMPTY_PDF_PAGES',
          `${label} PDF contains zero pages.`,
        );
      }
      const copiedPages = await targetDoc.copyPages(sourceDoc, pageIndices);
      for (const page of copiedPages) {
        targetDoc.addPage(page);
      }
      return;
    }

    const embedded =
      format === 'PNG'
        ? await targetDoc.embedPng(normalizedBytes)
        : await targetDoc.embedJpg(normalizedBytes);

    const page = targetDoc.addPage([A4_PAGE_SIZE.WIDTH, A4_PAGE_SIZE.HEIGHT]);
    const maxW = A4_PAGE_SIZE.WIDTH - A4_PAGE_SIZE.MARGIN * 2;
    const maxH = A4_PAGE_SIZE.HEIGHT - A4_PAGE_SIZE.MARGIN * 2;
    const dims = embedded.scaleToFit(maxW, maxH);

    page.drawImage(embedded, {
      x: (A4_PAGE_SIZE.WIDTH - dims.width) / 2,
      y: (A4_PAGE_SIZE.HEIGHT - dims.height) / 2,
      width: dims.width,
      height: dims.height,
    });
  }
}

export const kycPdfMergerService = new KycPdfMergerService();
