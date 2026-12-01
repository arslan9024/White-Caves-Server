export function registerHenryHandlersHelper(orch: any): void {
    orch.registeredAssistants.add('henry');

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
}
