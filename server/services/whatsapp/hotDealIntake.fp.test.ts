import { describe, it, expect } from 'vitest';
import {
  PRIMARY_MASTER_PHONE,
  buildMasterDocumentRequestCopy,
  classifyInboundDocumentType,
  extractNegotiationTerms,
  shouldShiftToPrimaryMaster,
} from './hotDealIntake.fp';

describe('hotDealIntake.fp', () => {
  it('shifts both WARM and HOT to Primary Master and keeps ICE_COLD/COLD on Hunter Fleet', () => {
    expect(shouldShiftToPrimaryMaster('ICE_COLD')).toBe(false);
    expect(shouldShiftToPrimaryMaster('COLD')).toBe(false);
    expect(shouldShiftToPrimaryMaster('WARM')).toBe(true);
    expect(shouldShiftToPrimaryMaster('HOT')).toBe(true);
  });

  it('builds role-specific document request copy without unit/plot numbers (AEG-043-P)', () => {
    const landlordMsg = buildMasterDocumentRequestCopy('LANDLORD', 'DAMAC Hills 2 Villa 412');
    expect(landlordMsg).toContain(PRIMARY_MASTER_PHONE);
    expect(landlordMsg).toContain('Title Deed');
    expect(landlordMsg).not.toContain('412');

    const buyerMsg = buildMasterDocumentRequestCopy('BUYER', 'DAMAC Hills 2');
    expect(buyerMsg).toContain('RERA Form B / F');
    expect(buyerMsg).toContain('Emirates ID');
  });

  it('extracts AED amount, cheque count, and target date from negotiation messages', () => {
    const terms = extractNegotiationTerms([
      'We can offer AED 95,000 in 2 cheques',
      'Move-in around 15/01/2027',
    ]);
    expect(terms.askingOrOfferAed).toBe(95000);
    expect(terms.chequeCount).toBe(2);
    expect(terms.targetDateText).toBe('15/01/2027');
  });

  it('classifies KYC/DLD documents and masks sensitive identifiers in filenames', () => {
    const doc = classifyInboundDocumentType(
      '784-1990-1234567-1_emirates_id.pdf',
      'Here is my EID',
      'application/pdf'
    );
    expect(doc.docType).toBe('EMIRATES_ID');
    expect(doc.maskedFilename).not.toContain('784-1990-1234567-1');
  });
});
