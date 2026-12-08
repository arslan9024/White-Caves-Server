import { describe, expect, it, vi } from 'vitest';
import type { SaleDeal } from '../../../shared/contracts/dealTypes.js';
import { DealOrchestratorService } from './dealOrchestrator.service.js';

describe('DealOrchestratorService', () => {
  it('triggers DLD PDF and socket emit on FORM_F_MOU_SIGNED', async () => {
    const generateDldPdf = vi.fn().mockResolvedValue(undefined);
    const emitDealEvent = vi.fn();
    const orchestrator = new DealOrchestratorService({ generateDldPdf, emitDealEvent });

    const deal: SaleDeal = {
      id: 'deal-1',
      kind: 'SALE',
      propertyId: 'prop-1',
      area: 'DAMAC Hills 2',
      stage: 'RERA_FORMS_A_AND_B_SIGNED',
      seller: { id: 's-1', role: 'SELLER' },
      buyer: { id: 'b-1', role: 'BUYER' },
      updatedAt: '2026-12-08T10:00:00Z',
    };

    const res = await orchestrator.applyEvent(deal, { type: 'SIGN_FORM_F_MOU' });
    expect(res.ok).toBe(true);
    expect(res.toStage).toBe('FORM_F_MOU_SIGNED');
    expect(generateDldPdf).toHaveBeenCalledWith(expect.objectContaining({ id: 'deal-1' }), 'FORM_F');
    expect(emitDealEvent).toHaveBeenCalledWith('deal-1', 'RERA_FORMS_A_AND_B_SIGNED', 'FORM_F_MOU_SIGNED');
  });
});
