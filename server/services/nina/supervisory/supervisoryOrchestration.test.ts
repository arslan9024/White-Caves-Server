import { describe, it, expect } from 'vitest';
import { evaluateRealTimeCoaching } from './realTimeCoach.fp.js';
import { routeLeadDynamically } from './dynamicLeadRouter.fp.js';

describe('Nina Supervisory Orchestration', () => {
  it('triggers NINA_EXECUTIVE_TAKEOVER on high-value deal with critical intent', () => {
    const directive = evaluateRealTimeCoaching({
      leadId: 'lead-hv-1',
      currentAgentRole: 'CAMPAIGN_RUNNER',
      estimatedDealValueAed: 3_500_000,
      microIntentScore: 80,
      unresolvedObjectionCount: 0,
    });
    expect(directive.action).toBe('NINA_EXECUTIVE_TAKEOVER');
  });

  it('injects silent coaching prompt when an objection arises on standard deal', () => {
    const directive = evaluateRealTimeCoaching({
      leadId: 'lead-std-1',
      currentAgentRole: 'LEASING_BOT',
      estimatedDealValueAed: 120_000,
      microIntentScore: 40,
      unresolvedObjectionCount: 1,
    });
    expect(directive.action).toBe('INJECT_SILENT_PROMPT');
    expect(directive.silentPrompt).toBeDefined();
  });

  it('dynamically routes hot sale lead from CAMPAIGN_RUNNER to SENIOR_CLOSER', () => {
    const decision = routeLeadDynamically({
      leadId: 'lead-sale-1',
      currentRole: 'CAMPAIGN_RUNNER',
      microIntentScore: 70,
      dealType: 'SALE',
      estimatedDealValueAed: 1_500_000,
    });
    expect(decision.targetRole).toBe('SENIOR_CLOSER');
    expect(decision.reassigned).toBe(true);
  });
});
