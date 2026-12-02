import { describe, it, expect } from 'vitest';
import { validateReraFormsCompleteness } from './reraFormsValidator.fp.js';

describe('reraFormsValidator.fp — RERA Form A/B/F/I Completeness', () => {
  it('validates SALE and COBROKE required forms', () => {
    expect(validateReraFormsCompleteness('SALE', ['FORM_A', 'FORM_B'])).toEqual({
      complete: false,
      missing: ['FORM_F'],
    });
    expect(validateReraFormsCompleteness('COBROKE', ['FORM_A', 'FORM_B', 'FORM_F', 'FORM_I'])).toEqual({
      complete: true,
      missing: [],
    });
  });
});
