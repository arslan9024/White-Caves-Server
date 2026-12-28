// sequenceIndex: 1.1.8.2.4.1 — Henry Legal & Compliance · Orchestrate · Protocol

export const HENRY_ORCHESTRATOR_ONTOLOGY = {
  object: 'LegalDocument',
  actor: 'Henry',
  action: 'OrchestrateComplianceAndDrafting',
} as const;

export interface HenryHandlerRegistrationResult {
  ok: boolean;
  status: 'registered';
  actor: typeof HENRY_ORCHESTRATOR_ONTOLOGY.actor;
  registeredEvents: readonly string[];
}

export function registerHenryHandlersHelper(orch: any): HenryHandlerRegistrationResult {
    orch.registeredAssistants.add('henry');
    const registeredEvents = [
      'cross:viewing_booked',
      'cross:offer_accepted',
      'nadia:lead_scored',
    ] as const;

    orch.onEvent('cross:viewing_booked', (payload: any) => {
      console.info(
        `[Orchestrator→Henry] Viewing for ${payload.propertyId} at ${payload.scheduledAt}. ` +
          `Generating viewing agreement.`
      );
    });

    orch.onEvent('cross:offer_accepted', (payload: any) => {
      console.info(
        `[Orchestrator→Henry] Offer AED ${payload.offerAmount.toLocaleString()} accepted ` +
          `on ${payload.propertyId}. Generating MOU.`
      );
    });

    orch.onEvent('nadia:lead_scored', (payload: any) => {
      if (payload.leadScore >= 80) {
        console.info(
          `[Orchestrator→Henry] High-value lead (score ${payload.leadScore}) in ` +
            `conversation ${payload.conversationId}. Pre-staging compliance check.`
        );
      }
    });

    console.info('[Orchestrator] Henry handlers registered.');
    return {
      ok: true,
      status: 'registered',
      actor: HENRY_ORCHESTRATOR_ONTOLOGY.actor,
      registeredEvents,
    };
}
