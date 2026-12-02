import { describe, it, expect } from 'vitest';
import { formatBilingualContractHeader } from './bilingualContractFields.fp.js';

describe('bilingualContractFields.fp — Ejari/Oqood EN/AR Fields', () => {
  it('formats bilingual EN/AR headers for EJARI and OQOOD', () => {
    expect(formatBilingualContractHeader('EJARI', 'EJ-2026-01')).toEqual({
      titleEn: 'Tenancy Contract (Ejari)',
      titleAr: 'عقد إيجار (إيجاري)',
      contractNumber: 'EJ-2026-01',
    });
  });
});
