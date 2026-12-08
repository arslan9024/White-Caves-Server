// server/services/deals/dealOrchestrator.service.ts (OOP Orchestrator - AEG-046, <350 lines)
import type { Deal, DealEvent, DealStage } from '../../../shared/contracts/dealTypes.js';
import { transitionDeal } from './dealLifecycle.fp.js';

export interface DealSideEffectAdapters {
  generateDldPdf?: (deal: Deal, formType: 'FORM_A_B' | 'FORM_F' | 'TENANCY') => Promise<void>;
  recordPdcAndDeposit?: (deal: Deal) => Promise<void>;
  runAmlKycCheck?: (deal: Deal) => Promise<void>;
  issueVatInvoice?: (deal: Deal) => Promise<void>;
  emitDealEvent?: (dealId: string, fromStage: DealStage, toStage: DealStage) => void;
}

export class DealOrchestratorService {
  constructor(private readonly adapters: DealSideEffectAdapters = {}) {}

  async applyEvent(deal: Deal, event: DealEvent): Promise<{
    ok: boolean;
    deal: Deal;
    fromStage?: DealStage;
    toStage?: DealStage;
    error?: string;
  }> {
    const result = transitionDeal(deal, event);
    if (!result.ok) {
      return { ok: false, deal: result.deal, error: result.error };
    }

    const updated = result.deal;
    await this.runStageSideEffects(updated, result.toStage);
    this.adapters.emitDealEvent?.(updated.id, result.fromStage, result.toStage);

    return {
      ok: true,
      deal: updated,
      fromStage: result.fromStage,
      toStage: result.toStage,
    };
  }

  private async runStageSideEffects(deal: Deal, toStage: DealStage): Promise<void> {
    if (toStage === 'TENANCY_CONTRACT_DRAFTED') {
      await this.adapters.generateDldPdf?.(deal, 'TENANCY');
    } else if (toStage === 'CHEQUES_AND_DEPOSIT_COLLECTED') {
      await this.adapters.recordPdcAndDeposit?.(deal);
    } else if (toStage === 'RERA_FORMS_A_AND_B_SIGNED') {
      await this.adapters.generateDldPdf?.(deal, 'FORM_A_B');
    } else if (toStage === 'FORM_F_MOU_SIGNED') {
      await this.adapters.generateDldPdf?.(deal, 'FORM_F');
    } else if (toStage === 'AML_KYC_AND_SECURITY_DEPOSIT') {
      await this.adapters.runAmlKycCheck?.(deal);
      await this.adapters.recordPdcAndDeposit?.(deal);
    } else if (toStage === 'DLD_TRUSTEE_TRANSFER' || toStage === 'EJARI_REGISTERED') {
      await this.adapters.issueVatInvoice?.(deal);
    }
  }
}
