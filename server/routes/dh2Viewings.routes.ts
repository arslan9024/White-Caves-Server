// server/routes/dh2Viewings.routes.ts (< 120 lines | AEG-042)
import type {
  BookViewingInput,
  Dh2ViewingOrchestratorService,
} from '../services/viewings/dh2ViewingOrchestrator.service';
import type { DealType, ViewingOutcome } from '../services/viewings/viewingPipeline.fp';

export function handleBookViewingFromInbox3(
  orchestrator: Dh2ViewingOrchestratorService,
  input: BookViewingInput
) {
  const result = orchestrator.bookFromInbox3(input);
  return {
    status: result.ok ? 201 : 400,
    body: result,
  };
}

export function handlePromoteViewingToDeal(
  orchestrator: Dh2ViewingOrchestratorService,
  viewingId: string,
  body: { outcome: ViewingOutcome; dealType: DealType }
) {
  const result = orchestrator.promoteToDeal(viewingId, body.outcome, body.dealType);
  return {
    status: 200,
    body: result,
  };
}
