import { describe, it, expect } from 'vitest';
import { extractWinLossPlaybook } from './winLossPlaybookExtractor.fp.js';
import { diagnoseDropOff } from './dropOffForensics.fp.js';
import { recalibrateKnowledgeWeights } from './selfEvaluatingGraph.fp.js';

describe('Nina Structured Learning & Pattern Extraction', () => {
  it('extracts pricing anchors, objection pivots, and closing CTAs from a won deal', () => {
    const playbook = extractWinLossPlaybook({
      dealId: 'deal-001',
      outcome: 'WON',
      clusterName: 'DAMAC Hills 2',
      dealType: 'LEASE',
      outboundTurns: [
        'Asking rent is AED 95,000 per year.',
        'I understand your concern, we can be flexible on cheques (4 PDCs).',
        'Shall we prepare Ejari and book a viewing for tomorrow?',
      ],
    });

    expect(playbook.pricingAnchors).toHaveLength(1);
    expect(playbook.objectionPivots).toHaveLength(1);
    expect(playbook.closingCtas).toHaveLength(1);
  });

  it('diagnoses SESSION_DISCONNECTED when SessionRecoveryService reports QUARANTINED_NEEDS_QR', () => {
    const diagnosis = diagnoseDropOff({
      sessionId: 'session-971505760056',
      recoveryTier: 'QUARANTINED_NEEDS_QR',
      consecutiveUnansweredOutbound: 0,
      repeatedTemplateCount: 0,
    });
    expect(diagnosis.rootCause).toBe('SESSION_DISCONNECTED');
    expect(diagnosis.confidence).toBe(95);
  });

  it('recalibrates knowledge graph weights upward when a low-predicted deal is WON', () => {
    const result = recalibrateKnowledgeWeights(
      { SERVICE_CHARGE_INQUIRY: 1.0 },
      [
        {
          dealId: 'deal-002',
          predictedProbability: 40,
          actualOutcome: 'WON',
          activeSignals: ['SERVICE_CHARGE_INQUIRY'],
        },
      ]
    );
    expect(result.updatedWeights.SERVICE_CHARGE_INQUIRY).toBeGreaterThan(1.0);
    expect(result.meanAbsoluteError).toBeCloseTo(0.6, 2);
  });
});
