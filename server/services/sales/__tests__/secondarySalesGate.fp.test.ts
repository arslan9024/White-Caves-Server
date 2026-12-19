import { describe, expect, it } from 'vitest';
import {
  TRUSTEE_OFFICE_EMAIL,
} from '../../../../shared/contracts/secondarySales.constants';
import type {
  MergedKycPdfEvidence,
  PartyContactDetails,
  PdfDocumentEvidence,
  TrusteeGateInput,
} from '../../../../shared/contracts/secondarySales.types';
import {
  evaluateTrusteeTransferGate,
  isPdfDocument,
  isStrictE164Mobile,
  isValidEmail,
} from '../../../../shared/domain/secondarySalesGate.fp';
import {
  calculateSecondarySaleCommissionAndVat,
  evaluateStage7Clearance,
} from '../secondarySalesFinance.fp';
import {
  getAllowedNextStages,
  validateSecondarySaleTransition,
} from '../secondarySalesPipeline.fp';
import {
  buildTrusteeDispatchPacket,
  toSecondarySaleDealDto,
} from '../trusteeDispatchPacket.fp';

function makePdf(fileName: string, overrides: Partial<PdfDocumentEvidence> = {}): PdfDocumentEvidence {
  return {
    fileName,
    mimeType: 'application/pdf',
    byteLength: 1024,
    magicHeader: '%PDF-',
    sha256: 'a'.repeat(64),
    pageCount: 1,
    uploadedAtIso: '2026-12-19T10:00:00.000Z',
    ...overrides,
  };
}

function makeMergedKyc(
  fileName: string,
  overrides: Partial<MergedKycPdfEvidence> = {},
): MergedKycPdfEvidence {
  return {
    ...makePdf(fileName, { pageCount: 2, subjectMetadata: 'WHITE_CAVES_KYC_MERGED_PASSPORT_EID' }),
    isSingleMergedPdf: true,
    containsPassport: true,
    containsEmiratesId: true,
    ...overrides,
  };
}

const VALID_SELLER: PartyContactDetails = {
  fullName: 'Rashid Al Maktoum',
  mobileE164: '+971501234567',
  email: 'seller@example.ae',
};

const VALID_BUYER: PartyContactDetails = {
  fullName: 'Sarah Jenkins',
  mobileE164: '+447911123456',
  email: 'buyer@example.co.uk',
};

function makePassingSecondaryInput(
  overrides: Partial<TrusteeGateInput> = {},
): TrusteeGateInput {
  return {
    businessActivity: 'SECONDARY_RESALE',
    titleDeedPdf: makePdf('title-deed.pdf'),
    developerNocPdf: makePdf('developer-noc.pdf'),
    contractFPdf: makePdf('contract-f.pdf'),
    contractFActivatedInDubaiRest: true,
    sellerMergedKycPdf: makeMergedKyc('seller-kyc.pdf'),
    buyerMergedKycPdf: makeMergedKyc('buyer-kyc.pdf'),
    seller: VALID_SELLER,
    buyer: VALID_BUYER,
    hasPowerOfAttorney: false,
    poaAttested: false,
    requiresValuationReport: false,
    proposedAppointmentDateIso: '2026-12-28T10:00:00.000Z',
    appointmentLocked: true,
    vatInvoiceIssued: true,
    vatCleared: true,
    commissionCleared: true,
    ...overrides,
  };
}

describe('secondarySalesGate.fp — 1–9 DLD Trustee Gate & 8-Stage Pipeline', () => {
  it('passes all required items and skips conditional POA/Valuation when inactive', () => {
    const result = evaluateTrusteeTransferGate(makePassingSecondaryInput());

    expect(result.trusteeGateBypassed).toBe(false);
    expect(result.passedCount).toBe(6);
    expect(result.failedCount).toBe(0);
    expect(result.skippedCount).toBe(3);
    expect(result.canScheduleTrustee).toBe(true);
    expect(result.canEnterStage6).toBe(true);
    expect(result.canClearStage7).toBe(true);
    expect(result.canEnterStage8).toBe(true);
    expect(result.blockingErrors).toEqual([]);

    expect(result.items[6]?.status).toBe('SKIPPED_OPTIONAL');
    expect(result.items[7]?.status).toBe('SKIPPED_OPTIONAL');
    expect(result.items[8]?.status).toBe('SKIPPED_OPTIONAL');
  });

  it('enforces PDF-only validation (rejects non-.pdf, wrong MIME, and missing/invalid %PDF- magic header)', () => {
    expect(isPdfDocument(makePdf('title.jpg'))).toBe(false);
    expect(isPdfDocument(makePdf('title.pdf', { mimeType: 'image/png' }))).toBe(false);
    expect(isPdfDocument(makePdf('title.pdf', { magicHeader: 'PNG' }))).toBe(false);
    expect(isPdfDocument(makePdf('title.pdf', { magicHeader: '' }))).toBe(false);

    const gate = evaluateTrusteeTransferGate(
      makePassingSecondaryInput({
        titleDeedPdf: makePdf('title-deed.png', { mimeType: 'image/png', magicHeader: 'PNG' }),
        developerNocPdf: makePdf('noc.pdf', { magicHeader: 'UNKNOWN' }),
      }),
    );

    expect(gate.items[0]?.status).toBe('FAILED');
    expect(gate.items[1]?.status).toBe('FAILED');
    expect(gate.canScheduleTrustee).toBe(false);
    expect(gate.canEnterStage6).toBe(false);
  });

  it('requires Contract F PDF to be activated in Dubai REST (Item 3)', () => {
    const gate = evaluateTrusteeTransferGate(
      makePassingSecondaryInput({
        contractFActivatedInDubaiRest: false,
      }),
    );

    expect(gate.items[2]?.status).toBe('FAILED');
    expect(gate.items[2]?.reasonCode).toBe('CONTRACT_F_NOT_ACTIVATED_IN_DUBAI_REST');
    expect(gate.canScheduleTrustee).toBe(false);
  });

  it('rejects unmerged or incomplete KYC PDFs for Seller (Item 4) and Buyer (Item 5)', () => {
    const gate = evaluateTrusteeTransferGate(
      makePassingSecondaryInput({
        sellerMergedKycPdf: makeMergedKyc('seller-passport-only.pdf', {
          isSingleMergedPdf: false,
          containsEmiratesId: false,
        }),
        buyerMergedKycPdf: makeMergedKyc('buyer-eid-only.pdf', {
          containsPassport: false,
        }),
      }),
    );

    expect(gate.items[3]?.status).toBe('FAILED');
    expect(gate.items[4]?.status).toBe('FAILED');
    expect(gate.canEnterStage6).toBe(false);
  });

  it('enforces strict E.164 mobile (rejects 050..., whitespace, landlines, LIDs) and valid email (Item 6)', () => {
    expect(isStrictE164Mobile('+971501234567')).toBe(true);
    expect(isStrictE164Mobile('+447911123456')).toBe(true);
    expect(isStrictE164Mobile('0501234567')).toBe(false);
    expect(isStrictE164Mobile(' +971501234567 ')).toBe(false);
    expect(isStrictE164Mobile('+97141234567')).toBe(false);
    expect(isStrictE164Mobile('+97121234567')).toBe(false);
    expect(isStrictE164Mobile('971501234567@lid')).toBe(false);
    expect(isStrictE164Mobile('971501234567@g.us')).toBe(false);

    expect(isValidEmail('buyer@whitecaves.ae')).toBe(true);
    expect(isValidEmail('invalid-email')).toBe(false);
    expect(isValidEmail(' buyer@whitecaves.ae ')).toBe(false);

    const gate = evaluateTrusteeTransferGate(
      makePassingSecondaryInput({
        seller: { fullName: 'Seller', mobileE164: '0501234567', email: 'seller@example.ae' },
        buyer: { fullName: 'Buyer', mobileE164: '+97141234567', email: 'bad-email' },
      }),
    );
    expect(gate.items[5]?.status).toBe('FAILED');
    expect(gate.canScheduleTrustee).toBe(false);
  });

  it('enforces conditional POA (Items 7 & 8) and Valuation Report (Item 9) when active', () => {
    const missingConditional = evaluateTrusteeTransferGate(
      makePassingSecondaryInput({
        hasPowerOfAttorney: true,
        poaAttested: false,
        attestedPoaPdf: makePdf('poa.pdf'),
        poaHolderMergedKycPdf: null,
        requiresValuationReport: true,
        valuationReportPdf: null,
      }),
    );

    expect(missingConditional.items[6]?.status).toBe('FAILED');
    expect(missingConditional.items[6]?.reasonCode).toBe('POA_NOT_ATTESTED');
    expect(missingConditional.items[7]?.status).toBe('FAILED');
    expect(missingConditional.items[8]?.status).toBe('FAILED');
    expect(missingConditional.canEnterStage6).toBe(false);

    const passingConditional = evaluateTrusteeTransferGate(
      makePassingSecondaryInput({
        hasPowerOfAttorney: true,
        poaAttested: true,
        attestedPoaPdf: makePdf('attested-poa.pdf'),
        poaHolderMergedKycPdf: makeMergedKyc('poa-holder-kyc.pdf'),
        requiresValuationReport: true,
        valuationReportPdf: makePdf('valuation-report.pdf'),
      }),
    );

    expect(passingConditional.passedCount).toBe(9);
    expect(passingConditional.failedCount).toBe(0);
    expect(passingConditional.skippedCount).toBe(0);
    expect(passingConditional.canScheduleTrustee).toBe(true);
  });

  it('blocks Stage 6 when proposed appointment date is missing and blocks Stage 8 when Stage 7 VAT/commission is incomplete', () => {
    const missingDateGate = evaluateTrusteeTransferGate(
      makePassingSecondaryInput({ proposedAppointmentDateIso: null, appointmentLocked: false }),
    );
    expect(missingDateGate.canScheduleTrustee).toBe(false);
    expect(missingDateGate.canEnterStage6).toBe(false);

    const stage6Block = validateSecondarySaleTransition({
      currentStage: 'DEVELOPER_NOC_AND_CLEARANCES',
      targetStage: 'TRUSTEE_TRANSFER_APPOINTMENT_GATE',
      businessActivity: 'SECONDARY_RESALE',
      gateEvaluation: missingDateGate,
    });
    expect(stage6Block.allowed).toBe(false);
    expect(stage6Block.httpStatus).toBe(422);

    const unpaidVatGate = evaluateTrusteeTransferGate(
      makePassingSecondaryInput({ vatCleared: false }),
    );
    expect(unpaidVatGate.canEnterStage6).toBe(true);
    expect(unpaidVatGate.canClearStage7).toBe(false);
    expect(unpaidVatGate.canEnterStage8).toBe(false);

    const stage7Block = validateSecondarySaleTransition({
      currentStage: 'TRUSTEE_TRANSFER_APPOINTMENT_GATE',
      targetStage: 'FINANCE_VAT_AND_COMMISSION_CLEARANCE',
      businessActivity: 'SECONDARY_RESALE',
      gateEvaluation: unpaidVatGate,
    });
    expect(stage7Block.allowed).toBe(false);
    expect(stage7Block.httpStatus).toBe(422);

    const stage8Block = validateSecondarySaleTransition({
      currentStage: 'FINANCE_VAT_AND_COMMISSION_CLEARANCE',
      targetStage: 'DLD_TRUSTEE_TRANSFER_COMPLETED',
      businessActivity: 'SECONDARY_RESALE',
      gateEvaluation: unpaidVatGate,
    });
    expect(stage8Block.allowed).toBe(false);
    expect(stage8Block.httpStatus).toBe(422);
  });

  it('bypasses 1–9 Trustee gate for OFF_PLAN_PRIMARY while still enforcing Stage 7 5% VAT & commission clearance', () => {
    const offPlanUnpaid = evaluateTrusteeTransferGate({
      businessActivity: 'OFF_PLAN_PRIMARY',
      vatInvoiceIssued: true,
      vatCleared: false,
      commissionCleared: true,
    });

    expect(offPlanUnpaid.trusteeGateBypassed).toBe(true);
    expect(offPlanUnpaid.skippedCount).toBe(9);
    expect(offPlanUnpaid.canScheduleTrustee).toBe(true);
    expect(offPlanUnpaid.canEnterStage6).toBe(true);
    expect(offPlanUnpaid.canClearStage7).toBe(false);
    expect(offPlanUnpaid.canEnterStage8).toBe(false);

    expect(
      getAllowedNextStages('DEVELOPER_NOC_AND_CLEARANCES', 'OFF_PLAN_PRIMARY'),
    ).toContain('FINANCE_VAT_AND_COMMISSION_CLEARANCE');

    const blockedDirectStage7 = validateSecondarySaleTransition({
      currentStage: 'DEVELOPER_NOC_AND_CLEARANCES',
      targetStage: 'FINANCE_VAT_AND_COMMISSION_CLEARANCE',
      businessActivity: 'OFF_PLAN_PRIMARY',
      gateEvaluation: offPlanUnpaid,
    });
    expect(blockedDirectStage7.allowed).toBe(false);
    expect(blockedDirectStage7.httpStatus).toBe(422);

    const offPlanPaid = evaluateTrusteeTransferGate({
      businessActivity: 'OFF_PLAN_PRIMARY',
      vatInvoiceIssued: true,
      vatCleared: true,
      commissionCleared: true,
    });
    const allowedDirectStage7 = validateSecondarySaleTransition({
      currentStage: 'DEVELOPER_NOC_AND_CLEARANCES',
      targetStage: 'FINANCE_VAT_AND_COMMISSION_CLEARANCE',
      businessActivity: 'OFF_PLAN_PRIMARY',
      gateEvaluation: offPlanPaid,
    });
    expect(allowedDirectStage7.allowed).toBe(true);
  });

  it('enforces 409 IMMUTABLE_COMPLETED_DEAL once Stage 8 deal is completed', () => {
    const passingGate = evaluateTrusteeTransferGate(makePassingSecondaryInput());
    const completedCheck = validateSecondarySaleTransition({
      currentStage: 'DLD_TRUSTEE_TRANSFER_COMPLETED',
      targetStage: 'FINANCE_VAT_AND_COMMISSION_CLEARANCE',
      businessActivity: 'SECONDARY_RESALE',
      completedAtIso: '2026-12-20T12:00:00.000Z',
      gateEvaluation: passingGate,
    });

    expect(completedCheck.allowed).toBe(false);
    expect(completedCheck.httpStatus).toBe(409);
    if (!completedCheck.allowed) {
      expect(completedCheck.code).toBe('IMMUTABLE_COMPLETED_DEAL');
    }
  });

  it('calculates 5% UAE FTA VAT + 2% commission and builds info@sealra.com dispatch packet', () => {
    const calc = calculateSecondarySaleCommissionAndVat(2_000_000, 2);
    expect(calc.grossCommissionAed).toBe(40_000);
    expect(calc.vatAmountAed).toBe(2_000);
    expect(calc.totalCommissionWithVatAed).toBe(42_000);

    const finance = evaluateStage7Clearance({
      salePriceAed: 2_000_000,
      commissionRatePct: 2,
      vatInvoiceNumber: 'WC-00105',
      vatCleared: true,
      commissionCleared: true,
    });
    expect(finance.canClearStage7).toBe(true);

    const gateEvaluation = evaluateTrusteeTransferGate(makePassingSecondaryInput());
    const packetRes = buildTrusteeDispatchPacket({
      dealNumber: 'WC-SEC-2026-001',
      businessActivity: 'SECONDARY_RESALE',
      proposedAppointmentDateIso: '2026-12-28T10:00:00.000Z',
      appointmentLocked: true,
      seller: VALID_SELLER,
      buyer: VALID_BUYER,
      checklistDocs: {
        titleDeedPdf: makePdf('title-deed.pdf'),
        developerNocPdf: makePdf('developer-noc.pdf'),
        contractFPdf: makePdf('contract-f.pdf'),
        sellerMergedKycPdf: makeMergedKyc('seller-kyc.pdf'),
        buyerMergedKycPdf: makeMergedKyc('buyer-kyc.pdf'),
      },
      gateEvaluation,
      financeSummary: finance,
      generatedAtIso: '2026-12-19T15:00:00.000Z',
    });

    expect(packetRes.ok).toBe(true);
    if (packetRes.ok) {
      expect(packetRes.packet.recipientEmail).toBe(TRUSTEE_OFFICE_EMAIL);
      expect(packetRes.packet.supervisorCode).toBe('SUP-SM-06');
      expect(packetRes.packet.supervisorName).toBe('Victoria Sterling');
      expect(packetRes.packet.checklistManifest).toHaveLength(9);
      expect(packetRes.packet.financeSummary.vatAmountAed).toBe(2_000);
    }

    const dto = toSecondarySaleDealDto({
      id: '507f1f77bcf86cd799439011',
      dealNumber: 'WC-SEC-2026-001',
      title: 'Marina Gate 2BR',
      location: 'Dubai Marina',
      businessActivity: 'SECONDARY_RESALE',
      stage: 'TRUSTEE_TRANSFER_APPOINTMENT_GATE',
      salePriceAed: 2_000_000,
      vatInvoiceNumber: 'WC-00105',
      vatCleared: true,
      commissionCleared: true,
      contractFActivated: true,
      sellerContactJson: VALID_SELLER,
      buyerContactJson: VALID_BUYER,
      checklistDocsJson: {
        titleDeedPdf: makePdf('title-deed.pdf'),
        developerNocPdf: makePdf('developer-noc.pdf'),
        contractFPdf: makePdf('contract-f.pdf'),
        sellerMergedKycPdf: makeMergedKyc('seller-kyc.pdf'),
        buyerMergedKycPdf: makeMergedKyc('buyer-kyc.pdf'),
      },
      proposedAppointmentDate: new Date('2026-12-28T10:00:00.000Z'),
      appointmentLockedAt: new Date('2026-12-19T14:00:00.000Z'),
      ...({ internalSecretToken: 'MUST_NOT_LEAK' } as Record<string, unknown>),
    });

    expect((dto as unknown as Record<string, unknown>).internalSecretToken).toBeUndefined();
    expect(dto.gateEvaluation.canEnterStage8).toBe(true);
    expect(dto.financeSummary.vatAmountAed).toBe(2_000);
  });
});
