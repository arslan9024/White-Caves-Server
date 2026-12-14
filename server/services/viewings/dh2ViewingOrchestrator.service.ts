// server/services/viewings/dh2ViewingOrchestrator.service.ts (< 350 lines | AEG-042 & AEG-046)
import {
  buildClientViewingConfirmation,
  buildLandlordViewingRequest,
  mapViewingOutcomeToDealStage,
  validateViewingSlotDubai,
  type DealBootstrapPayload,
  type DealType,
  type ViewingOutcome,
} from './viewingPipeline.fp';

export interface BookViewingInput {
  readonly threadId: string;
  readonly propertyId: string;
  readonly clusterName: string;
  readonly slotIso: string;
  readonly slotLabel: string;
  readonly agentName: string;
  readonly dealType: DealType;
  readonly notifyLandlord: boolean;
}

export interface BookViewingResult {
  readonly ok: boolean;
  readonly viewingId?: string;
  readonly status?: 'PENDING_LANDLORD' | 'CONFIRMED';
  readonly clientMessage?: string;
  readonly landlordMessage?: string;
  readonly error?: string;
}

export class Dh2ViewingOrchestratorService {
  public bookFromInbox3(input: BookViewingInput, nowUtc: Date = new Date()): BookViewingResult {
    const check = validateViewingSlotDubai(input.slotIso, nowUtc);
    if (!check.valid) {
      return { ok: false, error: check.reason };
    }
    const viewingId = `vw-${input.threadId}-${Date.now()}`;
    const clientMessage = buildClientViewingConfirmation(
      input.clusterName,
      input.slotLabel,
      input.agentName
    );
    const landlordMessage = input.notifyLandlord
      ? buildLandlordViewingRequest(input.clusterName, input.slotLabel)
      : undefined;

    return {
      ok: true,
      viewingId,
      status: input.notifyLandlord ? 'PENDING_LANDLORD' : 'CONFIRMED',
      clientMessage,
      landlordMessage,
    };
  }

  public promoteToDeal(
    viewingId: string,
    outcome: ViewingOutcome,
    dealType: DealType
  ): { ok: true; viewingId: string; deal: DealBootstrapPayload } {
    return {
      ok: true,
      viewingId,
      deal: mapViewingOutcomeToDealStage(outcome, dealType),
    };
  }
}
