import { describe, it, expect } from 'vitest';
import { classifyInquiryRole } from './intentClassifier.fp.js';

describe('intentClassifier.fp — Landlord vs Tenant Routing', () => {
  it('routes tenant inquiries immediately to Daisy (MGR-05-2)', () => {
    expect(classifyInquiryRole('Looking to rent a 3BR in Vardon, 4 cheques')).toEqual({
      role: 'TENANT',
      routeTo: 'Daisy (MGR-05-2)',
    });
  });

  it('routes landlord inquiries to Nina (Landlord Desk)', () => {
    expect(classifyInquiryRole('I am the owner selling my villa in Pacifica')).toEqual({
      role: 'LANDLORD',
      routeTo: 'Nina (Landlord Desk)',
    });
  });
});
