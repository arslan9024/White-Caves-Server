/**
 * @file shared/domain/secondarySalesGate.fp.ts
 * @description Single Canonical Isomorphic Pure-FP Evaluator for the 1–9 DLD Trustee Transfer Gate.
 *              Byte-for-byte identical across White-Caves-Server and White-Caves-Frontend.
 * @compliance AEG-042 (< 350 lines, zero hardcoded values), AEG-046 (Pure FP), TURING-ECOSYSTEM-SYNC-016
 */

import {
  E164_REGEX,
  EMAIL_REGEX,
  PDF_MAGIC_HEADER,
  PDF_MIME_TYPE,
  TRUSTEE_CHECKLIST_ITEMS,
  UAE_LANDLINE_E164_PREFIXES,
} from '../contracts/secondarySales.constants';
import type {
  MergedKycPdfEvidence,
  PartyContactDetails,
  PdfDocumentEvidence,
  TrusteeChecklistItemDefinition,
  TrusteeChecklistItemResult,
  TrusteeGateEvaluation,
  TrusteeGateInput,
} from '../contracts/secondarySales.types';
import { classifyPhoneTarget } from '../phone/phoneValidator.fp';

export function isPdfDocument(doc: PdfDocumentEvidence | null | undefined): boolean {
  if (!doc) return false;
  const fileName = typeof doc.fileName === 'string' ? doc.fileName.trim().toLowerCase() : '';
  const mimeType = typeof doc.mimeType === 'string' ? doc.mimeType.trim().toLowerCase() : '';
  return (
    fileName.endsWith('.pdf') &&
    mimeType === PDF_MIME_TYPE &&
    doc.magicHeader === PDF_MAGIC_HEADER
  );
}

export function isMergedKycPdf(doc: MergedKycPdfEvidence | null | undefined): boolean {
  return Boolean(
    doc &&
      isPdfDocument(doc) &&
      doc.isSingleMergedPdf === true &&
      doc.containsPassport === true &&
      doc.containsEmiratesId === true,
  );
}

export function isStrictE164Mobile(mobile: string | null | undefined): boolean {
  if (typeof mobile !== 'string') return false;
  if (!E164_REGEX.test(mobile)) return false;
  if (UAE_LANDLINE_E164_PREFIXES.some((prefix) => mobile.startsWith(prefix))) {
    return false;
  }
  const phone = classifyPhoneTarget(mobile);
  return (
    phone.salvaged === false &&
    (phone.classification === 'UAE_MOBILE' || phone.classification === 'INTL_MOBILE')
  );
}

export function isValidEmail(email: string | null | undefined): boolean {
  if (typeof email !== 'string') return false;
  if (email.trim() !== email) return false;
  return EMAIL_REGEX.test(email);
}

export function isValidPartyContact(party: PartyContactDetails | null | undefined): boolean {
  if (!party) return false;
  const hasName = typeof party.fullName === 'string' && party.fullName.trim().length > 0;
  return hasName && isStrictE164Mobile(party.mobileE164) && isValidEmail(party.email);
}

function isValidIsoTimestamp(raw: string | null | undefined): boolean {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  return !Number.isNaN(Date.parse(trimmed));
}

function passResult(def: TrusteeChecklistItemDefinition, message: string): TrusteeChecklistItemResult {
  return {
    itemNumber: def.itemNumber,
    key: def.key,
    label: def.label,
    status: 'PASSED',
    required: true,
    message,
  };
}

function failResult(
  def: TrusteeChecklistItemDefinition,
  reasonCode: string,
  message: string,
): TrusteeChecklistItemResult {
  return {
    itemNumber: def.itemNumber,
    key: def.key,
    label: def.label,
    status: 'FAILED',
    required: true,
    reasonCode,
    message,
  };
}

function skipResult(
  def: TrusteeChecklistItemDefinition,
  reasonCode: string,
  message: string,
): TrusteeChecklistItemResult {
  return {
    itemNumber: def.itemNumber,
    key: def.key,
    label: def.label,
    status: 'SKIPPED_OPTIONAL',
    required: false,
    reasonCode,
    message,
  };
}

function evaluateChecklistItem(
  def: TrusteeChecklistItemDefinition,
  input: TrusteeGateInput,
): TrusteeChecklistItemResult {
  switch (def.key) {
    case 'TITLE_DEED_PDF':
      return isPdfDocument(input.titleDeedPdf)
        ? passResult(def, 'Verified Title Deed PDF.')
        : failResult(def, 'INVALID_OR_MISSING_PDF', 'Title Deed must be a valid PDF document.');

    case 'DEVELOPER_NOC_PDF':
      return isPdfDocument(input.developerNocPdf)
        ? passResult(def, 'Verified Developer NOC PDF.')
        : failResult(def, 'INVALID_OR_MISSING_PDF', 'Developer NOC must be a valid PDF document.');

    case 'ACTIVATED_CONTRACT_F_PDF':
      if (!isPdfDocument(input.contractFPdf)) {
        return failResult(def, 'INVALID_OR_MISSING_PDF', 'Contract F (MOU) must be a valid PDF document.');
      }
      if (input.contractFActivatedInDubaiRest !== true) {
        return failResult(
          def,
          'CONTRACT_F_NOT_ACTIVATED_IN_DUBAI_REST',
          'Contract F PDF must be activated in Dubai REST.',
        );
      }
      return passResult(def, 'Verified Dubai REST activated Contract F PDF.');

    case 'SELLER_MERGED_KYC_PDF':
      return isMergedKycPdf(input.sellerMergedKycPdf)
        ? passResult(def, 'Verified Seller merged Passport + Emirates ID PDF.')
        : failResult(
            def,
            'INVALID_OR_MISSING_MERGED_KYC_PDF',
            'Seller KYC must be a single merged PDF containing Passport and Emirates ID.',
          );

    case 'BUYER_MERGED_KYC_PDF':
      return isMergedKycPdf(input.buyerMergedKycPdf)
        ? passResult(def, 'Verified Buyer merged Passport + Emirates ID PDF.')
        : failResult(
            def,
            'INVALID_OR_MISSING_MERGED_KYC_PDF',
            'Buyer KYC must be a single merged PDF containing Passport and Emirates ID.',
          );

    case 'PARTIES_E164_MOBILE_AND_EMAIL':
      return isValidPartyContact(input.seller) && isValidPartyContact(input.buyer)
        ? passResult(def, 'Verified Seller & Buyer strict E.164 mobile numbers and emails.')
        : failResult(
            def,
            'INVALID_PARTY_E164_OR_EMAIL',
            'Both Seller and Buyer require valid full names, strict E.164 mobile numbers, and valid emails.',
          );

    case 'CONDITIONAL_ATTESTED_POA_PDF':
      if (input.hasPowerOfAttorney !== true) {
        return skipResult(def, 'POA_NOT_APPLICABLE', 'No Power of Attorney active on deal.');
      }
      if (!isPdfDocument(input.attestedPoaPdf)) {
        return failResult(def, 'INVALID_OR_MISSING_PDF', 'Attested POA must be a valid PDF document.');
      }
      if (input.poaAttested !== true) {
        return failResult(def, 'POA_NOT_ATTESTED', 'Power of Attorney PDF must be marked attested.');
      }
      return passResult(def, 'Verified attested Power of Attorney PDF.');

    case 'CONDITIONAL_POA_HOLDER_MERGED_KYC_PDF':
      if (input.hasPowerOfAttorney !== true) {
        return skipResult(def, 'POA_NOT_APPLICABLE', 'No Power of Attorney active on deal.');
      }
      return isMergedKycPdf(input.poaHolderMergedKycPdf)
        ? passResult(def, 'Verified POA Holder merged Passport + Emirates ID PDF.')
        : failResult(
            def,
            'INVALID_OR_MISSING_MERGED_KYC_PDF',
            'POA Holder KYC must be a single merged PDF containing Passport and Emirates ID.',
          );

    case 'CONDITIONAL_VALUATION_REPORT_PDF':
      if (input.requiresValuationReport !== true) {
        return skipResult(def, 'VALUATION_REPORT_NOT_REQUIRED', 'Valuation report not required on deal.');
      }
      return isPdfDocument(input.valuationReportPdf)
        ? passResult(def, 'Verified Valuation Report PDF.')
        : failResult(def, 'INVALID_OR_MISSING_PDF', 'Valuation Report must be a valid PDF document.');
  }
}

export function evaluateTrusteeTransferGate(input: TrusteeGateInput): TrusteeGateEvaluation {
  const canClearStage7 = Boolean(
    input.vatInvoiceIssued && input.vatCleared && input.commissionCleared,
  );
  const hasValidAppointmentDate = isValidIsoTimestamp(input.proposedAppointmentDateIso);
  const appointmentLocked = Boolean(input.appointmentLocked);

  if (input.businessActivity === 'OFF_PLAN_PRIMARY') {
    const items = TRUSTEE_CHECKLIST_ITEMS.map((def) =>
      skipResult(
        def,
        'OFF_PLAN_PRIMARY_BYPASS',
        'Bypassed for OFF_PLAN_PRIMARY (Developer SPA & Oqood track).',
      ),
    );
    const blockingErrors = canClearStage7
      ? []
      : ['STAGE_7_VAT_AND_COMMISSION_CLEARANCE_INCOMPLETE'];

    return {
      businessActivity: input.businessActivity,
      trusteeGateBypassed: true,
      passedCount: 0,
      failedCount: 0,
      skippedCount: items.length,
      hasValidAppointmentDate,
      appointmentLocked,
      canScheduleTrustee: true,
      canEnterStage6: true,
      canClearStage7,
      canEnterStage8: canClearStage7,
      items,
      blockingErrors,
    };
  }

  const items = TRUSTEE_CHECKLIST_ITEMS.map((def) => evaluateChecklistItem(def, input));
  const passedCount = items.filter((item) => item.status === 'PASSED').length;
  const failedItems = items.filter((item) => item.status === 'FAILED');
  const skippedCount = items.filter((item) => item.status === 'SKIPPED_OPTIONAL').length;

  const canScheduleTrustee = failedItems.length === 0 && hasValidAppointmentDate;
  const canEnterStage6 = failedItems.length === 0 && hasValidAppointmentDate;
  const canEnterStage8 = canEnterStage6 && appointmentLocked && canClearStage7;

  const blockingErrors: string[] = failedItems.map(
    (item) => `ITEM_${item.itemNumber}_${item.key}:${item.reasonCode ?? 'FAILED'}`,
  );
  if (!hasValidAppointmentDate) {
    blockingErrors.push('MISSING_OR_INVALID_APPOINTMENT_DATE');
  }
  if (!appointmentLocked) {
    blockingErrors.push('TRUSTEE_APPOINTMENT_NOT_LOCKED');
  }
  if (!canClearStage7) {
    blockingErrors.push('STAGE_7_VAT_AND_COMMISSION_CLEARANCE_INCOMPLETE');
  }

  return {
    businessActivity: input.businessActivity,
    trusteeGateBypassed: false,
    passedCount,
    failedCount: failedItems.length,
    skippedCount,
    hasValidAppointmentDate,
    appointmentLocked,
    canScheduleTrustee,
    canEnterStage6,
    canClearStage7,
    canEnterStage8,
    items,
    blockingErrors,
  };
}
