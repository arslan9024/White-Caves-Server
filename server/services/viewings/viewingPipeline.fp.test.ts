import { describe, it, expect } from 'vitest';
import {
  buildClientViewingConfirmation,
  mapViewingOutcomeToDealStage,
  validateViewingSlotDubai,
} from './viewingPipeline.fp';

describe('viewingPipeline.fp', () => {
  it('validates Dubai viewing hours (09:00-20:00 GST) and 60-min advance notice', () => {
    const now = new Date('2026-12-14T06:00:00Z'); // 10:00 GST
    // 08:00 UTC = 12:00 GST -> valid
    expect(validateViewingSlotDubai('2026-12-14T08:00:00Z', now).valid).toBe(true);
    // 18:00 UTC = 22:00 GST -> outside hours
    expect(validateViewingSlotDubai('2026-12-14T18:00:00Z', now).valid).toBe(false);
    // 06:30 UTC = 10:30 GST -> < 60 min advance
    expect(validateViewingSlotDubai('2026-12-14T06:30:00Z', now).valid).toBe(false);
  });

  it('scrubs unit/plot numbers from client confirmation', () => {
    const msg = buildClientViewingConfirmation('Vardon Unit 123', 'Tomorrow 11:00 GST', 'Yamina');
    expect(msg).not.toContain('123');
    expect(msg).toContain('Vardon');
  });

  it('bootstraps Leasing and Sale deal stages', () => {
    const leasing = mapViewingOutcomeToDealStage('OFFER_MADE', 'LEASING');
    expect(leasing.ejariRequired).toBe(true);
    expect(leasing.requiredForms).toContain('Ejari');

    const sale = mapViewingOutcomeToDealStage('PROCEED_TO_CONTRACT', 'SALE');
    expect(sale.ejariRequired).toBe(false);
    expect(sale.requiredForms).toContain('Form F');
  });
});
