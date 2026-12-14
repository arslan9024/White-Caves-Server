// server/services/whatsapp/hotDealIntake.service.ts (< 350 lines | AEG-042 & AEG-046)
import type { LeadHeatTier } from './campaignDispatch.fp';
import {
  PRIMARY_MASTER_PHONE,
  buildMasterDocumentRequestCopy,
  classifyInboundDocumentType,
  extractNegotiationTerms,
  shouldShiftToPrimaryMaster,
  type ClassifiedKycDoc,
  type DealPartyRole,
  type ExtractedOfferTerms,
} from './hotDealIntake.fp';

export interface HotDealSocketEmitter {
  emit(event: string, payload: unknown): void;
}

export interface HotDealIntakeState {
  readonly threadId: string;
  readonly assignedAccount: string;
  readonly hunterOutreachPaused: boolean;
  readonly role: DealPartyRole;
  readonly clusterName: string;
  readonly extractedTerms: ExtractedOfferTerms;
  readonly documents: readonly ClassifiedKycDoc[];
  readonly dldDraftForm: 'FORM_A' | 'FORM_B' | 'FORM_F' | 'EJARI_TENANCY' | null;
  readonly updatedAtIso: string;
}

export class HotDealIntakeService {
  private readonly intakeMap = new Map<string, HotDealIntakeState>();

  public getIntakeState(threadId: string): HotDealIntakeState {
    return (
      this.intakeMap.get(threadId) ?? {
        threadId,
        assignedAccount: 'Hunter Fleet',
        hunterOutreachPaused: false,
        role: 'LANDLORD',
        clusterName: 'DAMAC Hills 2',
        extractedTerms: { askingOrOfferAed: null, chequeCount: null, targetDateText: null },
        documents: [],
        dldDraftForm: null,
        updatedAtIso: new Date().toISOString(),
      }
    );
  }

  public handleThreadHeatTransition(
    threadId: string,
    nextTier: LeadHeatTier,
    messages: readonly string[] = [],
    emitter?: HotDealSocketEmitter
  ): HotDealIntakeState {
    const current = this.getIntakeState(threadId);
    const shiftToMaster = shouldShiftToPrimaryMaster(nextTier);
    const extractedTerms =
      messages.length > 0 ? extractNegotiationTerms(messages) : current.extractedTerms;

    const updated: HotDealIntakeState = {
      ...current,
      assignedAccount: shiftToMaster ? PRIMARY_MASTER_PHONE : current.assignedAccount,
      hunterOutreachPaused: shiftToMaster ? true : current.hunterOutreachPaused,
      extractedTerms,
      updatedAtIso: new Date().toISOString(),
    };
    this.intakeMap.set(threadId, updated);

    if (shiftToMaster && emitter) {
      emitter.emit('inbox3:master-handoff', {
        threadId,
        heatTier: nextTier,
        masterAccount: PRIMARY_MASTER_PHONE,
        hunterOutreachPaused: true,
      });
    }
    return updated;
  }

  public ingestInboundDocument(
    threadId: string,
    filename: string,
    caption: string,
    mimeType: string
  ): HotDealIntakeState {
    const current = this.getIntakeState(threadId);
    const classified = classifyInboundDocumentType(filename, caption, mimeType);
    const updated: HotDealIntakeState = {
      ...current,
      documents: [...current.documents, classified],
      updatedAtIso: new Date().toISOString(),
    };
    this.intakeMap.set(threadId, updated);
    return updated;
  }

  public requestRequiredDocuments(
    threadId: string,
    role: DealPartyRole,
    clusterName: string
  ): { readonly state: HotDealIntakeState; readonly messageCopy: string } {
    const current = this.getIntakeState(threadId);
    const updated: HotDealIntakeState = {
      ...current,
      assignedAccount: PRIMARY_MASTER_PHONE,
      hunterOutreachPaused: true,
      role,
      clusterName,
      updatedAtIso: new Date().toISOString(),
    };
    this.intakeMap.set(threadId, updated);
    return {
      state: updated,
      messageCopy: buildMasterDocumentRequestCopy(role, clusterName),
    };
  }

  public prepareDldDraftFromHotThread(
    threadId: string,
    emitter?: HotDealSocketEmitter
  ): HotDealIntakeState {
    const current = this.getIntakeState(threadId);
    const formByRole: Record<DealPartyRole, 'FORM_A' | 'FORM_B' | 'FORM_F' | 'EJARI_TENANCY'> = {
      SELLER: 'FORM_A',
      BUYER: 'FORM_B',
      LANDLORD: 'EJARI_TENANCY',
      TENANT: 'EJARI_TENANCY',
    };
    const updated: HotDealIntakeState = {
      ...current,
      dldDraftForm: formByRole[current.role],
      updatedAtIso: new Date().toISOString(),
    };
    this.intakeMap.set(threadId, updated);
    emitter?.emit('inbox3:hot-deal-updated', updated);
    return updated;
  }
}

export const hotDealIntakeService = new HotDealIntakeService();
