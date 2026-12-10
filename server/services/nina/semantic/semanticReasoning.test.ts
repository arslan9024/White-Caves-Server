import { describe, expect, it } from 'vitest';
import {
  clusterObjectionsSemantically,
  anchorDldEjariMarketComp,
  selectAbPlaybook,
} from './semanticReasoning.fp.js';

describe('semanticReasoning.fp', () => {
  it('clusters real estate objections semantically by dominant theme', () => {
    const result = clusterObjectionsSemantically([
      'Your commission fee is too high, can you do 1%?',
      'I already have 3 other brokers, no exclusivity.',
      '2% brokerage fee is more than I want to pay.',
    ]);

    expect(result.totalObjections).toBe(3);
    expect(result.dominantCluster).toBe('COMMISSION_FEE');
    expect(result.clusters[0].count).toBe(2);
  });

  it('anchors quoted prices against DLD and Ejari market comps', () => {
    const saleAnchor = anchorDldEjariMarketComp({
      clusterName: 'Camelia',
      dealType: 'SALE',
      quotedAed: 1_500_000,
      areaSqFt: 1_000,
      dldMedianPricePerSqFtAed: 1_400,
    });
    expect(saleAnchor.positioning).toBe('PREMIUM');
    expect(saleAnchor.anchorLine).toContain('DLD Camelia median');

    const leaseAnchor = anchorDldEjariMarketComp({
      clusterName: 'Mimosa',
      dealType: 'LEASE',
      quotedAed: 110_000,
      areaSqFt: 1_200,
      ejariMedianAnnualRentAed: 112_000,
    });
    expect(leaseAnchor.positioning).toBe('AT_MARKET');
    expect(leaseAnchor.anchorLine).toContain('Ejari Mimosa median');
  });

  it('selects A/B playbook using UCB1 exploration-exploitation', () => {
    const selection = selectAbPlaybook([
      { dealId: 'd1', clusterName: 'Camelia', winCount: 8, lossCount: 2, closingCtas: ['Book viewing'] },
      { dealId: 'd2', clusterName: 'Camelia', winCount: 1, lossCount: 4, closingCtas: ['Send DLD comp'] },
    ]);
    expect(selection.selectedDealId).toBe('d1');
    expect(selection.totalTrials).toBe(15);

    const unexplored = selectAbPlaybook([
      { dealId: 'd1', clusterName: 'Camelia', winCount: 8, lossCount: 2, closingCtas: [] },
      { dealId: 'd3', clusterName: 'Camelia', winCount: 0, lossCount: 0, closingCtas: [] },
    ]);
    expect(unexplored.selectedDealId).toBe('d3');
  });
});
