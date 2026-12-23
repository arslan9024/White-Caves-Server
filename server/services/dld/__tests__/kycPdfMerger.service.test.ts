import { PDFDocument } from 'pdf-lib';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import {
  KYC_PDF_METADATA,
  MAX_UPLOAD_BYTES,
  PDF_MAGIC_HEADER,
} from '../../../../shared/contracts/secondarySales.constants';
import { evaluateTrusteeTransferGate } from '../../../../shared/domain/secondarySalesGate.fp';
import {
  isValidDirectMergedKycPdf,
  validatePdfUploadBytes,
} from '../kycPdfMerger.fp';
import { KycPdfMergeError } from '../kycPdfMerger.types';
import { kycPdfMergerService } from '../kycPdfMerger.service';

async function createSamplePdfBytes(label: string): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([400, 300]);
  page.drawText(label, { x: 40, y: 150, size: 16 });
  return doc.save();
}

// Minimal valid 1x1 transparent PNG
const VALID_1X1_PNG_BYTES = Uint8Array.from(
  Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    'base64',
  ),
);

function makeDirectPdfEvidence(fileName: string) {
  return {
    fileName,
    mimeType: 'application/pdf',
    byteLength: 512,
    magicHeader: PDF_MAGIC_HEADER,
    sha256: 'b'.repeat(64),
  };
}

describe('kycPdfMerger.service — Passport + Emirates ID PDF Merger', () => {
  it('merges separate Passport PDF and Emirates ID PDF into a single compliant PDF passing Items 4, 5, and 8', async () => {
    const passportBytes = await createSamplePdfBytes('PASSPORT SCAN');
    const emiratesIdBytes = await createSamplePdfBytes('EMIRATES ID SCAN');

    const sellerMerged = await kycPdfMergerService.mergePassportAndEmiratesId({
      passportScan: {
        bytes: passportBytes,
        mimeType: 'application/pdf',
        fileName: 'seller-passport.pdf',
      },
      emiratesIdScan: {
        bytes: emiratesIdBytes,
        mimeType: 'application/pdf',
        fileName: 'seller-eid.pdf',
      },
      partyRole: 'SELLER',
      dealNumber: 'WC-SEC-101',
    });

    const buyerMerged = await kycPdfMergerService.mergePassportAndEmiratesId({
      passportScan: {
        bytes: VALID_1X1_PNG_BYTES,
        mimeType: 'image/png',
        fileName: 'buyer-passport.png',
      },
      emiratesIdScan: {
        bytes: emiratesIdBytes,
        mimeType: 'application/pdf',
        fileName: 'buyer-eid.pdf',
      },
      partyRole: 'BUYER',
      dealNumber: 'WC-SEC-101',
    });

    const poaHolderMerged = await kycPdfMergerService.mergePassportAndEmiratesId({
      passportScan: {
        bytes: passportBytes,
        mimeType: 'application/pdf',
        fileName: 'poa-passport.pdf',
      },
      emiratesIdScan: {
        bytes: VALID_1X1_PNG_BYTES,
        mimeType: 'image/png',
        fileName: 'poa-eid.png',
      },
      partyRole: 'POA_HOLDER',
      dealNumber: 'WC-SEC-101',
    });

    expect(sellerMerged.pageCount).toBe(2);
    expect(buyerMerged.pageCount).toBe(2);
    expect(poaHolderMerged.pageCount).toBe(2);
    expect(sellerMerged.sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(sellerMerged.evidence.magicHeader).toBe(PDF_MAGIC_HEADER);
    expect(sellerMerged.evidence.subjectMetadata).toBe(KYC_PDF_METADATA.SUBJECT);

    const reloaded = await PDFDocument.load(buyerMerged.pdfBytes);
    expect(reloaded.getPageCount()).toBe(2);
    expect(reloaded.getSubject()).toBe(KYC_PDF_METADATA.SUBJECT);

    const gate = evaluateTrusteeTransferGate({
      businessActivity: 'SECONDARY_RESALE',
      titleDeedPdf: makeDirectPdfEvidence('title-deed.pdf'),
      developerNocPdf: makeDirectPdfEvidence('developer-noc.pdf'),
      contractFPdf: makeDirectPdfEvidence('contract-f.pdf'),
      contractFActivatedInDubaiRest: true,
      sellerMergedKycPdf: sellerMerged.evidence,
      buyerMergedKycPdf: buyerMerged.evidence,
      seller: {
        fullName: 'Seller One',
        mobileE164: '+971501112233',
        email: 'seller@whitecaves.ae',
      },
      buyer: {
        fullName: 'Buyer One',
        mobileE164: '+971551112233',
        email: 'buyer@whitecaves.ae',
      },
      hasPowerOfAttorney: true,
      poaAttested: true,
      attestedPoaPdf: makeDirectPdfEvidence('attested-poa.pdf'),
      poaHolderMergedKycPdf: poaHolderMerged.evidence,
      requiresValuationReport: false,
      proposedAppointmentDateIso: '2026-12-30T11:00:00.000Z',
      appointmentLocked: true,
      vatInvoiceIssued: true,
      vatCleared: true,
      commissionCleared: true,
    });

    expect(gate.items[3]?.status).toBe('PASSED');
    expect(gate.items[4]?.status).toBe('PASSED');
    expect(gate.items[7]?.status).toBe('PASSED');
    expect(gate.canScheduleTrustee).toBe(true);
    expect(gate.canEnterStage6).toBe(true);
    expect(gate.canEnterStage8).toBe(true);
  });

  it('rejects corrupt PDFs, spoofed MIME headers, and oversized files cleanly with 400 KycPdfMergeError', async () => {
    const validPdf = await createSamplePdfBytes('VALID');
    const corruptPdf = Uint8Array.from(Buffer.from('%PDF-1.7\nCORRUPT_BODY_NO_XREF', 'ascii'));
    const spoofedPdf = Uint8Array.from(Buffer.from('NOT_A_PDF_AT_ALL', 'ascii'));

    await expect(
      kycPdfMergerService.mergePassportAndEmiratesId({
        passportScan: { bytes: spoofedPdf, mimeType: 'application/pdf', fileName: 'fake.pdf' },
        emiratesIdScan: { bytes: validPdf, mimeType: 'application/pdf', fileName: 'eid.pdf' },
        partyRole: 'SELLER',
      }),
    ).rejects.toMatchObject({ name: 'KycPdfMergeError', statusCode: 400 });

    await expect(
      kycPdfMergerService.mergePassportAndEmiratesId({
        passportScan: { bytes: corruptPdf, mimeType: 'application/pdf', fileName: 'corrupt.pdf' },
        emiratesIdScan: { bytes: validPdf, mimeType: 'application/pdf', fileName: 'eid.pdf' },
        partyRole: 'BUYER',
      }),
    ).rejects.toBeInstanceOf(KycPdfMergeError);

    expect(() =>
      validatePdfUploadBytes(spoofedPdf, 'not-pdf.jpg', 'image/jpeg'),
    ).toThrowError(KycPdfMergeError);

    const oversized = new Uint8Array(MAX_UPLOAD_BYTES + 1);
    expect(() =>
      validatePdfUploadBytes(oversized, 'huge.pdf', 'application/pdf'),
    ).toThrowError(KycPdfMergeError);
  });

  it('distinguishes direct merged KYC PDFs from single-page unmerged PDFs', () => {
    expect(isValidDirectMergedKycPdf({ pageCount: 1 })).toBe(false);
    expect(isValidDirectMergedKycPdf({ pageCount: 2 })).toBe(true);
    expect(
      isValidDirectMergedKycPdf({
        pageCount: 1,
        subjectMetadata: KYC_PDF_METADATA.SUBJECT,
      }),
    ).toBe(true);
  });

  it('merges pooled Buffer slices with byteOffset > 0 (multer.memoryStorage regression for JPEG/PNG/PDF)', async () => {
    const rawJpeg = await sharp({
      create: { width: 4, height: 4, channels: 3, background: { r: 220, g: 38, b: 38 } },
    })
      .jpeg()
      .toBuffer();
    const rawPdf = Buffer.from(await createSamplePdfBytes('POOLED PDF'));

    const pooledJpeg = Buffer.concat([Buffer.alloc(23, 0xaa), rawJpeg, Buffer.alloc(19, 0xbb)]);
    const pooledPdf = Buffer.concat([Buffer.alloc(31, 0xcc), rawPdf, Buffer.alloc(11, 0xdd)]);

    const slicedJpeg = pooledJpeg.subarray(23, 23 + rawJpeg.length);
    const slicedPdf = pooledPdf.subarray(31, 31 + rawPdf.length);

    expect(slicedJpeg.byteOffset).toBe(pooledJpeg.byteOffset + 23);
    expect(slicedPdf.byteOffset).toBe(pooledPdf.byteOffset + 31);
    expect(slicedJpeg.byteOffset).toBeGreaterThan(0);
    expect(slicedPdf.byteOffset).toBeGreaterThan(0);

    const merged = await kycPdfMergerService.mergePassportAndEmiratesId({
      passportScan: {
        bytes: slicedJpeg,
        mimeType: 'image/jpeg',
        fileName: 'passport.jpg',
      },
      emiratesIdScan: {
        bytes: slicedPdf,
        mimeType: 'application/pdf',
        fileName: 'eid.pdf',
      },
      partyRole: 'SELLER',
      dealNumber: 'WC-SEC-POOLED',
    });

    expect(merged.pageCount).toBe(2);
    expect(merged.evidence.magicHeader).toBe(PDF_MAGIC_HEADER);
    const reloaded = await PDFDocument.load(merged.pdfBytes);
    expect(reloaded.getPageCount()).toBe(2);
  });
});
