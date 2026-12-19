import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import express, { type Express } from 'express';
import jwt from 'jsonwebtoken';
import { PDFDocument } from 'pdf-lib';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { KYC_PDF_METADATA, TRUSTEE_OFFICE_EMAIL } from '../../../shared/contracts/secondarySales.constants';
import { JWT_SECRET } from '../../config/env.js';
import { errorHandler } from '../../middleware/errorHandler.js';
import { SecondarySaleRepositoryService } from '../../services/sales/secondarySaleRepository.service';
import { SecondarySalesOrchestratorService } from '../../services/sales/secondarySalesOrchestrator.service';
import { createSecondarySalesDealsRouter } from '../secondarySalesDeals.routes';
import secondarySalesRouter from '../secondary-sales';

const VALID_1X1_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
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

function signToken(role: string): string {
  return jwt.sign({ id: `user-${role}`, email: `${role}@whitecaves.ae`, role }, JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: '1h',
  });
}

describe('Secondary Sales Deals API (/api/secondary-sales/deals/*)', () => {
  let tempUploadsDir: string;
  let repository: SecondarySaleRepositoryService;
  let sendEmailSpy: ReturnType<typeof vi.fn>;
  let app: Express;

  const agentToken = signToken('secondary-sales-agent');
  const buyerToken = signToken('buyer');

  beforeEach(async () => {
    tempUploadsDir = await fs.mkdtemp(path.join(os.tmpdir(), 'wc-sec-deals-'));
    repository = new SecondarySaleRepositoryService({ useMemoryFallback: true });
    sendEmailSpy = vi.fn().mockResolvedValue({
      success: true,
      messageId: 'dev_msg_sealra_001',
      devMode: true,
    });

    const orchestrator = new SecondarySalesOrchestratorService({
      repository,
      sendEmailFn: sendEmailSpy,
      uploadsDir: tempUploadsDir,
    });

    app = express();
    app.use(express.json());
    app.use('/api/secondary-sales/deals', createSecondarySalesDealsRouter(orchestrator));
    app.use('/api/secondary-sales', secondarySalesRouter);
    app.use(errorHandler);
  });

  afterAll(async () => {
    if (tempUploadsDir) {
      await fs.rm(tempUploadsDir, { recursive: true, force: true }).catch(() => undefined);
    }
  });

  it('enforces 401 unauthenticated and 403 RBAC, and returns 404 (never 500) on malformed :dealId', async () => {
    const unauth = await request(app).get('/api/secondary-sales/deals');
    expect(unauth.status).toBe(401);

    const forbidden = await request(app)
      .post('/api/secondary-sales/deals')
      .set('Authorization', `Bearer ${buyerToken}`)
      .send({ title: 'Marina Villa', location: 'Dubai Marina', salePriceAed: 2_000_000 });
    expect(forbidden.status).toBe(403);

    const malformed = await request(app)
      .get('/api/secondary-sales/deals/not-a-valid-24hex-object-id!')
      .set('Authorization', `Bearer ${agentToken}`);
    expect(malformed.status).toBe(404);
    expect(malformed.headers['x-data-classification']).toBe('INTERNAL');

    // Ensure mounting solely via secondary-sales.ts (/api/secondary-sales/deals) forwards properly
    const parentOnlyApp = express();
    parentOnlyApp.use(express.json());
    parentOnlyApp.use('/api/secondary-sales', secondarySalesRouter);
    parentOnlyApp.use(errorHandler);

    const viaParentMount = await request(parentOnlyApp)
      .get('/api/secondary-sales/deals')
      .set('Authorization', `Bearer ${agentToken}`);
    expect(viaParentMount.status).toBe(200);
    expect(viaParentMount.headers['x-data-classification']).toBe('INTERNAL');
    expect(viaParentMount.body.supervisorRouting.SECONDARY_RESALE.supervisorCode).toBe('SUP-SM-06');
  });

  it('assigns Floor 6 supervisors cleanly and rejects spoofed evidence fields on PATCH /checklist', async () => {
    const offPlanRes = await request(app)
      .post('/api/secondary-sales/deals')
      .set('Authorization', `Bearer ${agentToken}`)
      .send({
        title: 'Emaar Beachfront 2BR',
        location: 'Dubai Harbour',
        businessActivity: 'OFF_PLAN_PRIMARY',
        salePriceAed: 3_500_000,
      });

    expect(offPlanRes.status).toBe(201);
    expect(offPlanRes.headers['x-data-classification']).toBe('INTERNAL');
    expect(offPlanRes.body.data.supervisorCode).toBe('SUP-OP-06');
    expect(offPlanRes.body.data.supervisorName).toBe('Claire Sinclair');
    expect(offPlanRes.body.data.supervisorChain).toContain('SUP-OP-06');

    const secondaryRes = await request(app)
      .post('/api/secondary-sales/deals')
      .set('Authorization', `Bearer ${agentToken}`)
      .send({
        title: 'Palm Jumeirah Signature Villa',
        location: 'Palm Jumeirah',
        businessActivity: 'SECONDARY_RESALE',
        salePriceAed: 2_000_000,
      });

    expect(secondaryRes.status).toBe(201);
    expect(secondaryRes.body.data.supervisorCode).toBe('SUP-SM-06');
    expect(secondaryRes.body.data.supervisorName).toBe('Victoria Sterling');
    expect(secondaryRes.body.data.supervisorChain).toContain('SUP-SM-06');

    const dealId = secondaryRes.body.data.id as string;
    const spoofAttempt = await request(app)
      .patch(`/api/secondary-sales/deals/${dealId}/checklist`)
      .set('Authorization', `Bearer ${agentToken}`)
      .send({
        contractFActivated: true,
        titleDeedPdf: { fileName: 'spoof.pdf', magicHeader: '%PDF-', sha256: 'deadbeef' },
      });

    expect(spoofAttempt.status).toBe(400);
    expect(spoofAttempt.body.code).toBe('CLIENT_SPOOFED_EVIDENCE_REJECTED');
  });

  it('rejects non-PDF, corrupt PDF, and unmerged single-page KYC uploads, then merges Passport + EID via /kyc-merge', async () => {
    const createRes = await request(app)
      .post('/api/secondary-sales/deals')
      .set('Authorization', `Bearer ${agentToken}`)
      .send({ title: 'Downtown 1BR', location: 'Downtown Dubai', salePriceAed: 2_000_000 });
    const dealId = createRes.body.data.id as string;

    // Non-PDF rejected (400)
    const nonPdfRes = await request(app)
      .post(`/api/secondary-sales/deals/${dealId}/checklist/1/upload`)
      .set('Authorization', `Bearer ${agentToken}`)
      .attach('document', VALID_1X1_PNG, { filename: 'title.png', contentType: 'image/png' });
    expect(nonPdfRes.status).toBe(400);

    // Corrupt PDF rejected (400)
    const corruptRes = await request(app)
      .post(`/api/secondary-sales/deals/${dealId}/checklist/1/upload`)
      .set('Authorization', `Bearer ${agentToken}`)
      .attach('document', Buffer.from('%PDF-1.7\nBROKEN', 'ascii'), {
        filename: 'corrupt.pdf',
        contentType: 'application/pdf',
      });
    expect(corruptRes.status).toBe(400);
    expect(corruptRes.body.code).toBe('CORRUPT_OR_ENCRYPTED_PDF');

    // Direct single-page unmerged PDF rejected on item 4 (400)
    const singlePagePdf = await makePdfBuffer(['ONLY PASSPORT']);
    const unmergedRes = await request(app)
      .post(`/api/secondary-sales/deals/${dealId}/checklist/4/upload`)
      .set('Authorization', `Bearer ${agentToken}`)
      .attach('document', singlePagePdf, { filename: 'passport-only.pdf', contentType: 'application/pdf' });
    expect(unmergedRes.status).toBe(400);
    expect(unmergedRes.body.code).toBe('UNMERGED_SINGLE_PAGE_KYC_PDF');

    // /kyc-merge merges Passport PDF + Emirates ID PNG into valid 2-page PDF passing item 4
    const eidPng = VALID_1X1_PNG;
    const mergeSellerRes = await request(app)
      .post(`/api/secondary-sales/deals/${dealId}/kyc-merge`)
      .set('Authorization', `Bearer ${agentToken}`)
      .field('partyRole', 'SELLER')
      .attach('passport', singlePagePdf, { filename: 'seller-passport.pdf', contentType: 'application/pdf' })
      .attach('emiratesId', eidPng, { filename: 'seller-eid.png', contentType: 'image/png' });

    expect(mergeSellerRes.status).toBe(200);
    expect(mergeSellerRes.body.mergedEvidence.pageCount).toBe(2);
    expect(mergeSellerRes.body.mergedEvidence.subjectMetadata).toBe(KYC_PDF_METADATA.SUBJECT);
    expect(mergeSellerRes.body.data.gateEvaluation.items[3].status).toBe('PASSED');
  });

  it('enforces Stage 6 1–9 gate, Stage 7 5% VAT clearance, idempotent info@sealra.com dispatch, and Stage 8 409 immutability', async () => {
    const createRes = await request(app)
      .post('/api/secondary-sales/deals')
      .set('Authorization', `Bearer ${agentToken}`)
      .send({
        title: 'Dubai Hills Villa',
        location: 'Dubai Hills Estate',
        businessActivity: 'SECONDARY_RESALE',
        salePriceAed: 2_000_000,
      });
    const dealId = createRes.body.data.id as string;

    // Advance 1 -> 2 -> 3 -> 4 -> 5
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

    // Blocked at Stage 6 before checklist items pass
    const blockedSchedule = await request(app)
      .post(`/api/secondary-sales/deals/${dealId}/schedule-trustee`)
      .set('Authorization', `Bearer ${agentToken}`)
      .send({ proposedAppointmentDateIso: '2026-12-29T10:00:00.000Z' });
    expect(blockedSchedule.status).toBe(422);
    expect(blockedSchedule.body.code).toBe('TRUSTEE_GATE_OR_APPOINTMENT_BLOCKED');

    // Upload items 1, 2, 3 & merge KYC for Seller (4) & Buyer (5)
    const samplePdf = await makePdfBuffer(['DLD DOCUMENT']);
    for (const itemNum of [1, 2, 3]) {
      const up = await request(app)
        .post(`/api/secondary-sales/deals/${dealId}/checklist/${itemNum}/upload`)
        .set('Authorization', `Bearer ${agentToken}`)
        .attach('document', samplePdf, { filename: `doc-${itemNum}.pdf`, contentType: 'application/pdf' });
      expect(up.status).toBe(200);
    }
    for (const partyRole of ['SELLER', 'BUYER'] as const) {
      const merged = await request(app)
        .post(`/api/secondary-sales/deals/${dealId}/kyc-merge`)
        .set('Authorization', `Bearer ${agentToken}`)
        .field('partyRole', partyRole)
        .attach('passport', samplePdf, { filename: 'passport.pdf', contentType: 'application/pdf' })
        .attach('emiratesId', VALID_1X1_PNG, { filename: 'eid.png', contentType: 'image/png' });
      expect(merged.status).toBe(200);
    }

    // Update item 6 E.164 contacts & item 3 Dubai REST Contract F activation
    const patchRes = await request(app)
      .patch(`/api/secondary-sales/deals/${dealId}/checklist`)
      .set('Authorization', `Bearer ${agentToken}`)
      .send({
        contractFActivated: true,
        contractFReference: 'REST-F-2026-881',
        seller: { fullName: 'Tariq Al Mansoor', mobileE164: '+971501234567', email: 'tariq@example.ae' },
        buyer: { fullName: 'Elena Vance', mobileE164: '+447911123456', email: 'elena@example.co.uk' },
      });
    expect(patchRes.status).toBe(200);

    // Still blocked if proposedAppointmentDateIso is missing
    const missingDateRes = await request(app)
      .post(`/api/secondary-sales/deals/${dealId}/schedule-trustee`)
      .set('Authorization', `Bearer ${agentToken}`)
      .send({});
    expect(missingDateRes.status).toBe(422);

    // Schedule Trustee -> locks Stage 6 + dispatches info@sealra.com packet once
    const scheduleRes = await request(app)
      .post(`/api/secondary-sales/deals/${dealId}/schedule-trustee`)
      .set('Authorization', `Bearer ${agentToken}`)
      .send({ proposedAppointmentDateIso: '2026-12-29T10:00:00.000Z' });
    expect(scheduleRes.status).toBe(200);
    expect(scheduleRes.body.bypassed).toBe(false);
    expect(scheduleRes.body.idempotentReplay).toBe(false);
    expect(scheduleRes.body.data.stage).toBe('TRUSTEE_TRANSFER_APPOINTMENT_GATE');
    expect(scheduleRes.body.data.appointmentLockedAtIso).toBeTruthy();
    expect(scheduleRes.body.dispatchPacket.recipientEmail).toBe(TRUSTEE_OFFICE_EMAIL);
    expect(sendEmailSpy).toHaveBeenCalledTimes(1);

    // Idempotent replay does NOT re-send email
    const replayRes = await request(app)
      .post(`/api/secondary-sales/deals/${dealId}/schedule-trustee`)
      .set('Authorization', `Bearer ${agentToken}`)
      .send({ proposedAppointmentDateIso: '2026-12-29T10:00:00.000Z' });
    expect(replayRes.status).toBe(200);
    expect(replayRes.body.idempotentReplay).toBe(true);
    expect(sendEmailSpy).toHaveBeenCalledTimes(1);

    // Stage 7 blocked when VAT or commission not cleared (422)
    const blockedFinance = await request(app)
      .post(`/api/secondary-sales/deals/${dealId}/clear-finance`)
      .set('Authorization', `Bearer ${agentToken}`)
      .send({ vatCleared: false, commissionCleared: true });
    expect(blockedFinance.status).toBe(422);
    expect(blockedFinance.body.code).toBe('STAGE_7_FINANCE_CLEARANCE_INCOMPLETE');

    // Stage 7 passes when 5% UAE FTA VAT + commission cleared (2% of 2M = 40,000, VAT = 2,000)
    const clearedFinance = await request(app)
      .post(`/api/secondary-sales/deals/${dealId}/clear-finance`)
      .set('Authorization', `Bearer ${agentToken}`)
      .send({ vatCleared: true, commissionCleared: true });
    expect(clearedFinance.status).toBe(200);
    expect(clearedFinance.body.data.stage).toBe('FINANCE_VAT_AND_COMMISSION_CLEARANCE');
    expect(clearedFinance.body.data.commissionAmountAed).toBe(40_000);
    expect(clearedFinance.body.data.vatAmountAed).toBe(2_000);
    expect(clearedFinance.body.data.totalCommissionWithVatAed).toBe(42_000);

    // Stage 8 completion -> immutable, no duplicate email
    const completeRes = await request(app)
      .post(`/api/secondary-sales/deals/${dealId}/transition`)
      .set('Authorization', `Bearer ${agentToken}`)
      .send({ targetStage: 'DLD_TRUSTEE_TRANSFER_COMPLETED' });
    expect(completeRes.status).toBe(200);
    expect(completeRes.body.data.completedAtIso).toBeTruthy();
    expect(sendEmailSpy).toHaveBeenCalledTimes(1);

    // Further mutation returns 409 IMMUTABLE_COMPLETED_DEAL
    const immutablePatch = await request(app)
      .patch(`/api/secondary-sales/deals/${dealId}/checklist`)
      .set('Authorization', `Bearer ${agentToken}`)
      .send({ contractFActivated: false });
    expect(immutablePatch.status).toBe(409);
    expect(immutablePatch.body.code).toBe('IMMUTABLE_COMPLETED_DEAL');
  });

  it('bypasses 1–9 Trustee gate & info@sealra.com email for OFF_PLAN_PRIMARY while strictly enforcing Stage 7 5% VAT', async () => {
    const createRes = await request(app)
      .post('/api/secondary-sales/deals')
      .set('Authorization', `Bearer ${agentToken}`)
      .send({
        title: 'Creek Waters Off-Plan',
        location: 'Dubai Creek Harbour',
        businessActivity: 'OFF_PLAN_PRIMARY',
        salePriceAed: 1_500_000,
      });
    const dealId = createRes.body.data.id as string;

    const scheduleBypass = await request(app)
      .post(`/api/secondary-sales/deals/${dealId}/schedule-trustee`)
      .set('Authorization', `Bearer ${agentToken}`)
      .send({});
    expect(scheduleBypass.status).toBe(200);
    expect(scheduleBypass.body.bypassed).toBe(true);
    expect(scheduleBypass.body.dispatchPacket).toBeNull();
    expect(sendEmailSpy).not.toHaveBeenCalled();

    // Advance 1 -> 2 -> 3 -> 4 -> 5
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

    // Direct jump 5 -> 7 blocked until 5% VAT & commission are cleared
    const blockedStage7 = await request(app)
      .post(`/api/secondary-sales/deals/${dealId}/transition`)
      .set('Authorization', `Bearer ${agentToken}`)
      .send({ targetStage: 'FINANCE_VAT_AND_COMMISSION_CLEARANCE' });
    expect(blockedStage7.status).toBe(422);

    // Clear Stage 7 VAT (2% of 1.5M = 30,000, 5% VAT = 1,500) -> Stage 8 allowed without Trustee email
    const clearStage7 = await request(app)
      .post(`/api/secondary-sales/deals/${dealId}/clear-finance`)
      .set('Authorization', `Bearer ${agentToken}`)
      .send({ vatCleared: true, commissionCleared: true });
    expect(clearStage7.status).toBe(200);
    expect(clearStage7.body.data.vatAmountAed).toBe(1_500);

    const completeOffPlan = await request(app)
      .post(`/api/secondary-sales/deals/${dealId}/transition`)
      .set('Authorization', `Bearer ${agentToken}`)
      .send({ targetStage: 'DLD_TRUSTEE_TRANSFER_COMPLETED' });
    expect(completeOffPlan.status).toBe(200);
    expect(sendEmailSpy).not.toHaveBeenCalled();
  });
});
