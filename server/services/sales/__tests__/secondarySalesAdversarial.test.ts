import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import express, { type Express } from 'express';
import jwt from 'jsonwebtoken';
import { PDFDocument } from 'pdf-lib';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PDF_MAGIC_HEADER,
  TRUSTEE_OFFICE_EMAIL,
} from '../../../../shared/contracts/secondarySales.constants';
import type {
  MergedKycPdfEvidence,
  PartyContactDetails,
  PdfDocumentEvidence,
} from '../../../../shared/contracts/secondarySales.types';
import {
  evaluateTrusteeTransferGate,
  isPdfDocument,
  isStrictE164Mobile,
  isValidEmail,
} from '../../../../shared/domain/secondarySalesGate.fp';
import { JWT_SECRET } from '../../../config/env.js';
import { errorHandler } from '../../../middleware/errorHandler.js';
import { createSecondarySalesDealsRouter } from '../../../routes/secondarySalesDeals.routes';
import { SecondarySaleRepositoryService } from '../secondarySaleRepository.service';
import { SecondarySalesOrchestratorService } from '../secondarySalesOrchestrator.service';

// Minimal valid 1x1 PNG
const VALID_1X1_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

// Minimal valid 1x1 baseline JPEG (SOI + APP0 + DQT + SOF0 + DHT + SOS + EOI)
const VALID_1X1_JPEG_BYTES = Uint8Array.from(
  Buffer.from(
    '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/2wBDAQMDAwQDBAgEBAgQCwkLEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBD/wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAb/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAAAAX/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCdAB//2Q==',
    'base64',
  ),
);
const VALID_1X1_JPEG_BUFFER = Buffer.from(VALID_1X1_JPEG_BYTES);
// >8KB valid JPEG (inserts a 9000-byte JPEG COM marker after FF D8) so Buffer.allocUnsafe avoids Node's 8KB slab pool (byteOffset === 0)
const COM_PAYLOAD = Buffer.alloc(9000, 0x41);
const COM_SEGMENT = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from([(COM_PAYLOAD.length + 2) >> 8, (COM_PAYLOAD.length + 2) & 0xff]), COM_PAYLOAD]);
const VALID_LARGE_JPEG_BUFFER = Buffer.concat([
  VALID_1X1_JPEG_BUFFER.subarray(0, 2),
  COM_SEGMENT,
  VALID_1X1_JPEG_BUFFER.subarray(2),
]);

// Minimal PDF bytes carrying an /Encrypt trailer & object so pdf-lib detects encryption
const ENCRYPTED_PDF_STUB = Buffer.from(
  '%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Filter /Standard /V 1 /R 2 /O (0123456789abcdef0123456789abcdef) /U (0123456789abcdef0123456789abcdef) /P -4 >>\nendobj\n4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] >>\nendobj\ntrailer\n<< /Size 5 /Root 1 0 R /Encrypt 3 0 R >>\n%%EOF\n',
  'ascii',
);

async function makePdfBuffer(pages: string[], subject?: string): Promise<Buffer> {
  const doc = await PDFDocument.create();
  for (const label of pages) {
    const page = doc.addPage([400, 300]);
    page.drawText(label, { x: 40, y: 150, size: 14 });
  }
  if (subject) doc.setSubject(subject);
  return Buffer.from(await doc.save());
}

function signToken(role = 'secondary-sales-agent'): string {
  return jwt.sign({ id: `user-${role}`, email: `${role}@whitecaves.ae`, role }, JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: '1h',
  });
}

const VALID_SELLER: PartyContactDetails = {
  fullName: 'Rashid Al Maktoum',
  mobileE164: '+971501234567',
  email: 'seller@example.ae',
};

const VALID_BUYER: PartyContactDetails = {
  fullName: 'Elena Vance',
  mobileE164: '+447911123456',
  email: 'buyer@example.co.uk',
};

describe('Adversarial, Boundary & Concurrency Probes — Secondary Sales & DLD Trustee Gate', () => {
  let tempUploadsDir: string;
  let repository: SecondarySaleRepositoryService;
  let sendEmailSpy: ReturnType<typeof vi.fn>;
  let orchestrator: SecondarySalesOrchestratorService;
  let app: Express;
  const agentToken = signToken('secondary-sales-agent');

  beforeEach(async () => {
    tempUploadsDir = await fs.mkdtemp(path.join(os.tmpdir(), 'wc-sec-adv-'));
    repository = new SecondarySaleRepositoryService({ useMemoryFallback: true });
    sendEmailSpy = vi.fn().mockResolvedValue({
      success: true,
      messageId: 'dev_msg_adv_001',
      devMode: true,
    });
    orchestrator = new SecondarySalesOrchestratorService({
      repository,
      sendEmailFn: sendEmailSpy,
      uploadsDir: tempUploadsDir,
    });
    app = express();
    app.use(express.json());
    app.use('/api/secondary-sales/deals', createSecondarySalesDealsRouter(orchestrator));
    app.use(errorHandler);
  });

  afterAll(async () => {
    if (tempUploadsDir) {
      await fs.rm(tempUploadsDir, { recursive: true, force: true }).catch(() => undefined);
    }
  });

  async function createAndAdvanceToStage5(
    businessActivity: 'SECONDARY_RESALE' | 'OFF_PLAN_PRIMARY' = 'SECONDARY_RESALE',
    opts: { hasPowerOfAttorney?: boolean; requiresValuationReport?: boolean } = {},
  ): Promise<string> {
    const createRes = await request(app)
      .post('/api/secondary-sales/deals')
      .set('Authorization', `Bearer ${agentToken}`)
      .send({
        title: `Adversarial Probe Deal (${businessActivity})`,
        location: 'Palm Jumeirah',
        businessActivity,
        salePriceAed: 2_000_000,
        ...opts,
      });
    expect(createRes.status).toBe(201);
    const dealId = createRes.body.data.id as string;

    for (const stage of [
      'VIEWING_AND_OFFER_NEGOTIATION',
      'FORM_A_B_AND_CONTRACT_F_MOU',
      'KYC_AML_AND_SECURITY_DEPOSIT',
      'DEVELOPER_NOC_AND_CLEARANCES',
    ]) {
      const tr = await request(app)
        .post(`/api/secondary-sales/deals/${dealId}/transition`)
        .set('Authorization', `Bearer ${agentToken}`)
        .send({ targetStage: stage });
      expect(tr.status).toBe(200);
    }
    return dealId;
  }

  async function populatePassingSecondaryChecklist(
    dealId: string,
    opts: { withPoa?: boolean; withValuation?: boolean } = {},
  ): Promise<void> {
    const samplePdf = await makePdfBuffer(['VALID DLD DOC']);
    for (const itemNum of [1, 2, 3]) {
      const up = await request(app)
        .post(`/api/secondary-sales/deals/${dealId}/checklist/${itemNum}/upload`)
        .set('Authorization', `Bearer ${agentToken}`)
        .attach('document', samplePdf, { filename: `item-${itemNum}.pdf`, contentType: 'application/pdf' });
      expect(up.status).toBe(200);
    }

    for (const role of ['SELLER', 'BUYER'] as const) {
      const merged = await request(app)
        .post(`/api/secondary-sales/deals/${dealId}/kyc-merge`)
        .set('Authorization', `Bearer ${agentToken}`)
        .field('partyRole', role)
        .attach('passport', VALID_1X1_PNG, { filename: `${role}-passport.png`, contentType: 'image/png' })
        .attach('emiratesId', samplePdf, { filename: `${role}-eid.pdf`, contentType: 'application/pdf' });
      expect(merged.status).toBe(200);
    }

    if (opts.withPoa) {
      const poaUp = await request(app)
        .post(`/api/secondary-sales/deals/${dealId}/checklist/7/upload`)
        .set('Authorization', `Bearer ${agentToken}`)
        .attach('document', samplePdf, { filename: 'poa.pdf', contentType: 'application/pdf' });
      expect(poaUp.status).toBe(200);

      const poaMerge = await request(app)
        .post(`/api/secondary-sales/deals/${dealId}/kyc-merge`)
        .set('Authorization', `Bearer ${agentToken}`)
        .field('partyRole', 'POA_HOLDER')
        .attach('passport', samplePdf, { filename: 'poa-passport.pdf', contentType: 'application/pdf' })
        .attach('emiratesId', VALID_1X1_PNG, { filename: 'poa-eid.png', contentType: 'image/png' });
      expect(poaMerge.status).toBe(200);
    }

    if (opts.withValuation) {
      const valUp = await request(app)
        .post(`/api/secondary-sales/deals/${dealId}/checklist/9/upload`)
        .set('Authorization', `Bearer ${agentToken}`)
        .attach('document', samplePdf, { filename: 'valuation.pdf', contentType: 'application/pdf' });
      expect(valUp.status).toBe(200);
    }

    const patchRes = await request(app)
      .patch(`/api/secondary-sales/deals/${dealId}/checklist`)
      .set('Authorization', `Bearer ${agentToken}`)
      .send({
        contractFActivated: true,
        contractFReference: 'REST-F-ADV-001',
        seller: VALID_SELLER,
        buyer: VALID_BUYER,
        ...(opts.withPoa ? { hasPowerOfAttorney: true, poaAttested: true } : {}),
        ...(opts.withValuation ? { requiresValuationReport: true } : {}),
      });
    expect(patchRes.status).toBe(200);
  }

  describe('1. Adversarial PDF, Corrupt/Encrypted & Merged-KYC Checks', () => {
    it('rejects fake .pdf uploads (PNG, JPEG, TXT, HTML renamed to fake.pdf with application/pdf MIME) with 400 and FAILED gate', async () => {
      const dealId = await createAndAdvanceToStage5();
      const spoofedPayloads: Array<{ label: string; bytes: Buffer }> = [
        { label: 'PNG bytes as fake.pdf', bytes: VALID_1X1_PNG },
        { label: 'JPEG bytes as fake.pdf', bytes: VALID_1X1_JPEG_BUFFER },
        { label: 'TXT bytes as fake.pdf', bytes: Buffer.from('Plain text pretending to be PDF', 'utf8') },
        { label: 'HTML bytes as fake.pdf', bytes: Buffer.from('<html><body><script>alert(1)</script></body></html>', 'utf8') },
      ];

      for (const sample of spoofedPayloads) {
        const res = await request(app)
          .post(`/api/secondary-sales/deals/${dealId}/checklist/1/upload`)
          .set('Authorization', `Bearer ${agentToken}`)
          .attach('document', sample.bytes, {
            filename: 'fake.pdf',
            contentType: 'application/pdf',
          });
        expect(res.status, sample.label).toBe(400);
        expect(res.body.code).toBe('PDF_ONLY_REQUIRED');
      }

      // Also verify pure evaluator rejects non-%PDF- magicHeader even with .pdf filename & application/pdf MIME
      const fakeEvidence: PdfDocumentEvidence = {
        fileName: 'fake.pdf',
        mimeType: 'application/pdf',
        magicHeader: 'PNG',
      };
      expect(isPdfDocument(fakeEvidence)).toBe(false);
    });

    it('rejects corrupt and encrypted PDF bytes cleanly with 400 (never 500) on both /upload and /kyc-merge', async () => {
      const dealId = await createAndAdvanceToStage5();
      const validPdf = await makePdfBuffer(['VALID']);
      const corruptPdf = Buffer.from('%PDF-1.7\n%corrupt_xref_missing', 'ascii');

      for (const [label, buf] of [
        ['corrupt PDF', corruptPdf],
        ['encrypted PDF', ENCRYPTED_PDF_STUB],
      ] as const) {
        const upRes = await request(app)
          .post(`/api/secondary-sales/deals/${dealId}/checklist/1/upload`)
          .set('Authorization', `Bearer ${agentToken}`)
          .attach('document', buf, { filename: 'bad.pdf', contentType: 'application/pdf' });
        expect(upRes.status, `upload ${label}`).toBe(400);
        expect(upRes.body.code).toBe('CORRUPT_OR_ENCRYPTED_PDF');

        const mergeRes = await request(app)
          .post(`/api/secondary-sales/deals/${dealId}/kyc-merge`)
          .set('Authorization', `Bearer ${agentToken}`)
          .field('partyRole', 'SELLER')
          .attach('passport', buf, { filename: 'passport.pdf', contentType: 'application/pdf' })
          .attach('emiratesId', validPdf, { filename: 'eid.pdf', contentType: 'application/pdf' });
        expect(mergeRes.status, `kyc-merge ${label}`).toBe(400);
        expect(mergeRes.body.code).toBe('CORRUPT_OR_ENCRYPTED_KYC_INPUT');
      }
    });

    it('rejects direct single-page PDF on merged-KYC items 4, 5, and 8 (400), while /kyc-merge (PNG/PDF + JPEG/PDF) passes gate and Stage 6', async () => {
      const dealId = await createAndAdvanceToStage5('SECONDARY_RESALE', { hasPowerOfAttorney: true });
      const singlePagePdf = await makePdfBuffer(['UNMERGED SINGLE PAGE']);

      for (const itemNumber of [4, 5, 8]) {
        const res = await request(app)
          .post(`/api/secondary-sales/deals/${dealId}/checklist/${itemNumber}/upload`)
          .set('Authorization', `Bearer ${agentToken}`)
          .attach('document', singlePagePdf, { filename: 'single.pdf', contentType: 'application/pdf' });
        expect(res.status, `item ${itemNumber} direct single-page`).toBe(400);
        expect(res.body.code).toBe('UNMERGED_SINGLE_PAGE_KYC_PDF');
      }

      // Combine PNG + PDF via /kyc-merge for Seller (4), PDF + PDF for Buyer (5), PNG + PDF for POA Holder (8)
      const sellerMerge = await request(app)
        .post(`/api/secondary-sales/deals/${dealId}/kyc-merge`)
        .set('Authorization', `Bearer ${agentToken}`)
        .field('partyRole', 'SELLER')
        .attach('passport', VALID_1X1_PNG, { filename: 'p.png', contentType: 'image/png' })
        .attach('emiratesId', singlePagePdf, { filename: 'e.pdf', contentType: 'application/pdf' });
      expect(sellerMerge.status).toBe(200);
      expect(sellerMerge.body.mergedEvidence.magicHeader).toBe(PDF_MAGIC_HEADER);
      expect(sellerMerge.body.mergedEvidence.pageCount).toBe(2);

      const buyerMerge = await request(app)
        .post(`/api/secondary-sales/deals/${dealId}/kyc-merge`)
        .set('Authorization', `Bearer ${agentToken}`)
        .field('partyRole', 'BUYER')
        .attach('passport', singlePagePdf, { filename: 'p.pdf', contentType: 'application/pdf' })
        .attach('emiratesId', VALID_1X1_PNG, { filename: 'e.png', contentType: 'image/png' });
      expect(buyerMerge.status).toBe(200);

      const poaMerge = await request(app)
        .post(`/api/secondary-sales/deals/${dealId}/kyc-merge`)
        .set('Authorization', `Bearer ${agentToken}`)
        .field('partyRole', 'POA_HOLDER')
        .attach('passport', VALID_1X1_PNG, { filename: 'poa-p.png', contentType: 'image/png' })
        .attach('emiratesId', singlePagePdf, { filename: 'poa-e.pdf', contentType: 'application/pdf' });
      expect(poaMerge.status).toBe(200);

      for (const itemNum of [1, 2, 3, 7]) {
        const up = await request(app)
          .post(`/api/secondary-sales/deals/${dealId}/checklist/${itemNum}/upload`)
          .set('Authorization', `Bearer ${agentToken}`)
          .attach('document', singlePagePdf, { filename: `doc-${itemNum}.pdf`, contentType: 'application/pdf' });
        expect(up.status).toBe(200);
      }

      const patch = await request(app)
        .patch(`/api/secondary-sales/deals/${dealId}/checklist`)
        .set('Authorization', `Bearer ${agentToken}`)
        .send({
          contractFActivated: true,
          poaAttested: true,
          seller: VALID_SELLER,
          buyer: VALID_BUYER,
        });
      expect(patch.status).toBe(200);
      expect(patch.body.data.gateEvaluation.items[3].status).toBe('PASSED');
      expect(patch.body.data.gateEvaluation.items[4].status).toBe('PASSED');
      expect(patch.body.data.gateEvaluation.items[7].status).toBe('PASSED');

      const sched = await request(app)
        .post(`/api/secondary-sales/deals/${dealId}/schedule-trustee`)
        .set('Authorization', `Bearer ${agentToken}`)
        .send({ proposedAppointmentDateIso: '2026-12-29T10:00:00.000Z' });
      expect(sched.status).toBe(200);
      expect(sched.body.data.stage).toBe('TRUSTEE_TRANSFER_APPOINTMENT_GATE');
    });

    it('PROBE: /kyc-merge must accept valid JPEG uploads through multer (even when Buffer.byteOffset > 0)', async () => {
      const dealId = await createAndAdvanceToStage5();
      const isolatedJpeg = Uint8Array.from(VALID_1X1_JPEG_BYTES);
      expect(isolatedJpeg.byteOffset).toBe(0);

      // Direct call with isolated Uint8Array (byteOffset === 0) succeeds, proving the JPEG itself is 100% valid
      const directResult = await orchestrator.mergeKycDocuments(
        dealId,
        'SELLER',
        { originalname: 'p.png', mimetype: 'image/png', buffer: VALID_1X1_PNG },
        { originalname: 'e.jpg', mimetype: 'image/jpeg', buffer: isolatedJpeg },
      );
      expect(directResult.mergedEvidence.pageCount).toBe(2);

      // Uploading the exact same valid JPEG via HTTP multipart /kyc-merge fails with 400 SOI not found in JPEG
      const httpJpegMerge = await request(app)
        .post(`/api/secondary-sales/deals/${dealId}/kyc-merge`)
        .set('Authorization', `Bearer ${agentToken}`)
        .field('partyRole', 'BUYER')
        .attach('passport', VALID_1X1_PNG, { filename: 'p.png', contentType: 'image/png' })
        .attach('emiratesId', Buffer.from(isolatedJpeg), { filename: 'eid.jpg', contentType: 'image/jpeg' });
      expect(httpJpegMerge.status).toBe(200);
    });

    it('rejects all spoofed evidence fields on PATCH /checklist with 400 CLIENT_SPOOFED_EVIDENCE_REJECTED', async () => {
      const dealId = await createAndAdvanceToStage5();
      const spoofPayloads = [
        { magicHeader: '%PDF-' },
        { isSingleMergedPdf: true },
        { containsPassport: true },
        { containsEmiratesId: true },
        { sha256: 'deadbeef'.repeat(8) },
        { url: '/uploads/secondary-sales/spoof.pdf' },
        { sellerMergedKycPdf: { isSingleMergedPdf: true, containsPassport: true, containsEmiratesId: true } },
        { checklistDocs: { titleDeedPdf: { fileName: 'spoof.pdf', mimeType: 'application/pdf' } } },
      ];

      for (const payload of spoofPayloads) {
        const res = await request(app)
          .patch(`/api/secondary-sales/deals/${dealId}/checklist`)
          .set('Authorization', `Bearer ${agentToken}`)
          .send(payload);
        expect(res.status, JSON.stringify(payload)).toBe(400);
        expect(res.body.code).toBe('CLIENT_SPOOFED_EVIDENCE_REJECTED');
      }
    });
  });

  describe('2. Phone & Email Edge Cases (Item 6)', () => {
    it('rejects local UAE, landlines, WhatsApp LID/JID, and whitespace mobiles, while passing strict E.164 + valid email', () => {
      const invalidMobiles = [
        '0501234567',
        '+97141234567',
        '+97121234567',
        '+97131234567',
        '+97161234567',
        '+97171234567',
        '+97191234567',
        '971501234567@lid',
        '971501234567@c.us',
        '971501234567@s.whatsapp.net',
        '120363000001@g.us',
        ' +971501234567 ',
        '+971511234567',
        '+97150123456',
      ];
      for (const mobile of invalidMobiles) {
        expect(isStrictE164Mobile(mobile), `expected invalid: ${mobile}`).toBe(false);
        const gate = evaluateTrusteeTransferGate({
          businessActivity: 'SECONDARY_RESALE',
          seller: { fullName: 'Seller', mobileE164: mobile, email: 'seller@example.ae' },
          buyer: VALID_BUYER,
        });
        expect(gate.items[5]?.status, `item 6 for ${mobile}`).toBe('FAILED');
      }

      expect(isStrictE164Mobile('+971501234567')).toBe(true);
      expect(isStrictE164Mobile('+447911123456')).toBe(true);
      expect(isValidEmail('buyer@example.co.uk')).toBe(true);
      expect(isValidEmail(' buyer@example.co.uk ')).toBe(false);
      expect(isValidEmail('not-an-email')).toBe(false);
      expect(isValidEmail('user@localhost')).toBe(false);

      const passing = evaluateTrusteeTransferGate({
        businessActivity: 'SECONDARY_RESALE',
        seller: VALID_SELLER,
        buyer: VALID_BUYER,
      });
      expect(passing.items[5]?.status).toBe('PASSED');
    });
  });

  describe('3. Conditional Items 7, 8, 9 & Stage 6/7/8 Concurrency & Bypass', () => {
    it('skips POA (7, 8) and Valuation (9) when inactive, and blocks Stage 6/8 when active without attested PDF/merged KYC/Valuation', async () => {
      const inactiveDealId = await createAndAdvanceToStage5('SECONDARY_RESALE', {
        hasPowerOfAttorney: false,
        requiresValuationReport: false,
      });
      await populatePassingSecondaryChecklist(inactiveDealId);

      const detailRes = await request(app)
        .get(`/api/secondary-sales/deals/${inactiveDealId}`)
        .set('Authorization', `Bearer ${agentToken}`);
      expect(detailRes.body.data.gateEvaluation.items[6].status).toBe('SKIPPED_OPTIONAL');
      expect(detailRes.body.data.gateEvaluation.items[7].status).toBe('SKIPPED_OPTIONAL');
      expect(detailRes.body.data.gateEvaluation.items[8].status).toBe('SKIPPED_OPTIONAL');

      const schedOk = await request(app)
        .post(`/api/secondary-sales/deals/${inactiveDealId}/schedule-trustee`)
        .set('Authorization', `Bearer ${agentToken}`)
        .send({ proposedAppointmentDateIso: '2026-12-29T10:00:00.000Z' });
      expect(schedOk.status).toBe(200);

      // Active POA without attested PDF or merged KYC -> FAILED and blocks Stage 6
      const activePoaDealId = await createAndAdvanceToStage5('SECONDARY_RESALE', {
        hasPowerOfAttorney: true,
        requiresValuationReport: true,
      });
      await populatePassingSecondaryChecklist(activePoaDealId, { withPoa: false, withValuation: false });

      const activeDetail = await request(app)
        .get(`/api/secondary-sales/deals/${activePoaDealId}`)
        .set('Authorization', `Bearer ${agentToken}`);
      expect(activeDetail.body.data.gateEvaluation.items[6].status).toBe('FAILED');
      expect(activeDetail.body.data.gateEvaluation.items[7].status).toBe('FAILED');
      expect(activeDetail.body.data.gateEvaluation.items[8].status).toBe('FAILED');

      const blockedSched = await request(app)
        .post(`/api/secondary-sales/deals/${activePoaDealId}/schedule-trustee`)
        .set('Authorization', `Bearer ${agentToken}`)
        .send({ proposedAppointmentDateIso: '2026-12-29T10:00:00.000Z' });
      expect(blockedSched.status).toBe(422);

      // Also verify Stage 8 transition is blocked when POA/Valuation are active & incomplete
      const blockedStage8 = await request(app)
        .post(`/api/secondary-sales/deals/${activePoaDealId}/transition`)
        .set('Authorization', `Bearer ${agentToken}`)
        .send({ targetStage: 'DLD_TRUSTEE_TRANSFER_COMPLETED' });
      expect(blockedStage8.status).toBe(422);
    });

    it('handles concurrent Promise.all([scheduleTrustee, scheduleTrustee]) from Stage 5 with at most ONE email', async () => {
      const dealId = await createAndAdvanceToStage5();
      await populatePassingSecondaryChecklist(dealId);

      const results = await Promise.allSettled([
        orchestrator.scheduleTrustee(dealId, { proposedAppointmentDateIso: '2026-12-29T10:00:00.000Z' }),
        orchestrator.scheduleTrustee(dealId, { proposedAppointmentDateIso: '2026-12-29T10:00:00.000Z' }),
      ]);

      const fulfilled = results.filter((r) => r.status === 'fulfilled');
      const rejected = results.filter((r) => r.status === 'rejected');
      expect(fulfilled.length).toBeGreaterThanOrEqual(1);
      expect(fulfilled.length + rejected.length).toBe(2);
      expect(sendEmailSpy).toHaveBeenCalledTimes(1);
      expect(sendEmailSpy).toHaveBeenCalledWith(
        expect.objectContaining({ to: TRUSTEE_OFFICE_EMAIL }),
      );
    });

    it('PROBE: concurrent scheduleTrustee while sendEmailFn is in-flight at Stage 6 must still send at most ONE email', async () => {
      let releaseEmail!: () => void;
      const emailGate = new Promise<void>((resolve) => {
        releaseEmail = resolve;
      });
      const slowEmailSpy = vi.fn().mockImplementation(async () => {
        await emailGate;
        return { success: true, messageId: 'slow_msg_1', devMode: true };
      });
      const slowOrch = new SecondarySalesOrchestratorService({
        repository,
        sendEmailFn: slowEmailSpy,
        uploadsDir: tempUploadsDir,
      });

      const created = await slowOrch.createDeal({
        title: 'Slow Email Concurrency Probe',
        location: 'Dubai Marina',
        businessActivity: 'SECONDARY_RESALE',
        salePriceAed: 2_000_000,
      });
      for (const stage of [
        'VIEWING_AND_OFFER_NEGOTIATION',
        'FORM_A_B_AND_CONTRACT_F_MOU',
        'KYC_AML_AND_SECURITY_DEPOSIT',
        'DEVELOPER_NOC_AND_CLEARANCES',
      ] as const) {
        await slowOrch.transitionStage(created.id, stage);
      }
      await populatePassingSecondaryChecklist(created.id);

      // Start first scheduleTrustee (locks Stage 6 and pauses inside slowEmailSpy)
      const firstCall = slowOrch.scheduleTrustee(created.id, {
        proposedAppointmentDateIso: '2026-12-29T10:00:00.000Z',
      });
      // Yield microtasks so firstCall completes atomicUpdate and enters sendEmailFn
      await new Promise((r) => setTimeout(r, 15));

      // Second concurrent call arrives while email #1 is still in flight
      const secondCall = slowOrch.scheduleTrustee(created.id, {
        proposedAppointmentDateIso: '2026-12-29T10:00:00.000Z',
      });
      await new Promise((r) => setTimeout(r, 15));

      releaseEmail();
      await Promise.allSettled([firstCall, secondCall]);

      expect(slowEmailSpy).toHaveBeenCalledTimes(1);
    });

    it('PROBE: concurrent checklist uploads on different items must not overwrite checklistDocsJson', async () => {
      const dealId = await createAndAdvanceToStage5();
      const pdf1 = await makePdfBuffer(['TITLE DEED']);
      const pdf2 = await makePdfBuffer(['DEVELOPER NOC']);

      await Promise.all([
        orchestrator.uploadChecklistDocument(dealId, 1, {
          originalname: 'title.pdf',
          mimetype: 'application/pdf',
          buffer: pdf1,
        }),
        orchestrator.uploadChecklistDocument(dealId, 2, {
          originalname: 'noc.pdf',
          mimetype: 'application/pdf',
          buffer: pdf2,
        }),
      ]);

      const deal = await orchestrator.getDeal(dealId);
      expect(deal.checklistDocs.titleDeedPdf).toBeTruthy();
      expect(deal.checklistDocs.developerNocPdf).toBeTruthy();
    });

    it('enforces OFF_PLAN_PRIMARY Trustee bypass + Stage 7/8 VAT block + Stage 8 409 immutability on all endpoints', async () => {
      const offPlanId = await createAndAdvanceToStage5('OFF_PLAN_PRIMARY');
      const sched = await request(app)
        .post(`/api/secondary-sales/deals/${offPlanId}/schedule-trustee`)
        .set('Authorization', `Bearer ${agentToken}`)
        .send({});
      expect(sched.status).toBe(200);
      expect(sched.body.bypassed).toBe(true);
      expect(sched.body.dispatchPacket).toBeNull();
      expect(sendEmailSpy).not.toHaveBeenCalled();

      // Blocked from Stage 7 & Stage 8 when VAT / commission clearance incomplete
      const blockedFin = await request(app)
        .post(`/api/secondary-sales/deals/${offPlanId}/clear-finance`)
        .set('Authorization', `Bearer ${agentToken}`)
        .send({ vatCleared: true, commissionCleared: false });
      expect(blockedFin.status).toBe(422);

      const blockedStage7 = await request(app)
        .post(`/api/secondary-sales/deals/${offPlanId}/transition`)
        .set('Authorization', `Bearer ${agentToken}`)
        .send({ targetStage: 'FINANCE_VAT_AND_COMMISSION_CLEARANCE' });
      expect(blockedStage7.status).toBe(422);

      const clearOk = await request(app)
        .post(`/api/secondary-sales/deals/${offPlanId}/clear-finance`)
        .set('Authorization', `Bearer ${agentToken}`)
        .send({ vatCleared: true, commissionCleared: true });
      expect(clearOk.status).toBe(200);

      const completeRes = await request(app)
        .post(`/api/secondary-sales/deals/${offPlanId}/transition`)
        .set('Authorization', `Bearer ${agentToken}`)
        .send({ targetStage: 'DLD_TRUSTEE_TRANSFER_COMPLETED' });
      expect(completeRes.status).toBe(200);
      expect(sendEmailSpy).not.toHaveBeenCalled();

      // Stage 8 completed deal rejects ALL further mutations/transitions with 409
      const patchAfter = await request(app)
        .patch(`/api/secondary-sales/deals/${offPlanId}/checklist`)
        .set('Authorization', `Bearer ${agentToken}`)
        .send({ contractFActivated: true });
      expect(patchAfter.status).toBe(409);
      expect(patchAfter.body.code).toBe('IMMUTABLE_COMPLETED_DEAL');

      const transAfter = await request(app)
        .post(`/api/secondary-sales/deals/${offPlanId}/transition`)
        .set('Authorization', `Bearer ${agentToken}`)
        .send({ targetStage: 'FINANCE_VAT_AND_COMMISSION_CLEARANCE' });
      expect(transAfter.status).toBe(409);
      expect(transAfter.body.code).toBe('IMMUTABLE_COMPLETED_DEAL');

      const schedAfter = await request(app)
        .post(`/api/secondary-sales/deals/${offPlanId}/schedule-trustee`)
        .set('Authorization', `Bearer ${agentToken}`)
        .send({});
      expect(schedAfter.status).toBe(409);
      expect(schedAfter.body.code).toBe('IMMUTABLE_COMPLETED_DEAL');

      const finAfter = await request(app)
        .post(`/api/secondary-sales/deals/${offPlanId}/clear-finance`)
        .set('Authorization', `Bearer ${agentToken}`)
        .send({ vatCleared: true, commissionCleared: true });
      expect(finAfter.status).toBe(409);
      expect(finAfter.body.code).toBe('IMMUTABLE_COMPLETED_DEAL');
    });
  });
});
