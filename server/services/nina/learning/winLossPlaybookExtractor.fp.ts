/**
 * winLossPlaybookExtractor.fp.ts
 * White Caves Real Estate LLC — AI Nina Win/Loss Playbook Extractor (AEG-042)
 *
 * Extracts exact phrasing, objection-handling sequences, and pricing anchors
 * from closed deals, storing them as reusable templates for frontline agents.
 */

import { PLAYBOOK_PATTERNS } from './learningPipeline.constants.js';

export interface ClosedDealTranscript {
  dealId: string;
  outcome: 'WON' | 'LOST';
  clusterName: string;
  dealType: 'SALE' | 'LEASE';
  outboundTurns: string[];
}

export interface PlaybookTemplate {
  dealId: string;
  outcome: 'WON' | 'LOST';
  clusterName: string;
  dealType: 'SALE' | 'LEASE';
  pricingAnchors: string[];
  objectionPivots: string[];
  closingCtas: string[];
}

/**
 * Pure FP extractor: distills closed-deal outbound turns into structured
 * win/loss playbook templates.
 */
export function extractWinLossPlaybook(deal: ClosedDealTranscript): PlaybookTemplate {
  const pricingAnchors: string[] = [];
  const objectionPivots: string[] = [];
  const closingCtas: string[] = [];

  for (const turn of deal.outboundTurns) {
    const trimmed = turn.trim();
    if (!trimmed) continue;

    if (PLAYBOOK_PATTERNS.PRICING_ANCHOR.test(trimmed)) {
      pricingAnchors.push(trimmed);
    }
    if (PLAYBOOK_PATTERNS.OBJECTION_PIVOT.test(trimmed)) {
      objectionPivots.push(trimmed);
    }
    if (PLAYBOOK_PATTERNS.CLOSING_CTA.test(trimmed)) {
      closingCtas.push(trimmed);
    }
  }

  return {
    dealId: deal.dealId,
    outcome: deal.outcome,
    clusterName: deal.clusterName,
    dealType: deal.dealType,
    pricingAnchors,
    objectionPivots,
    closingCtas,
  };
}
