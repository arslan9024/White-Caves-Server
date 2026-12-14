// server/services/leads/dh2ClusterLedger.fp.test.ts
import { describe, expect, it } from 'vitest';
import {
  derivePropertyStatusFromReply,
  mergeOwnerAndUnitsGraph,
  normalizeDh2ClusterName,
} from './dh2ClusterLedger.fp';

describe('dh2ClusterLedger.fp', () => {
  it('normalizes DAMAC Hills 2 cluster names', () => {
    expect(normalizeDh2ClusterName('Vardon Cluster - DH2')).toBe('vardon');
    expect(normalizeDh2ClusterName('Victoria')).toBe('victoria');
    expect(normalizeDh2ClusterName('Unknown Phase')).toBe('other_dh2');
  });

  it('groups multiple units under one canonical E.164 owner and excludes non-landlords', () => {
    const plan = mergeOwnerAndUnitsGraph(
      [
        { phone: '0501234567', ownerName: 'Ali', cluster: 'Vardon', unitId: 'V-1' },
        { phone: '+971501234567', ownerName: 'Ali', cluster: 'Primrose', unitId: 'P-2' },
        { phone: '0559998888', ownerName: 'Broker', cluster: 'Victoria', unitId: 'VIC-3' },
      ],
      [
        { phone: '+971501234567', name: 'Ali', role: 'LANDLORD' },
        { phone: '+971559998888', name: 'Broker', role: 'EXTERNAL_AGENT' },
      ],
      new Set(['971501234567@c.us']),
    );

    expect(plan.owners).toHaveLength(1);
    expect(plan.owners[0].unitIds).toEqual(['V-1', 'P-2']);
    expect(plan.owners[0].fleetHistory).toBe('PREVIOUSLY_CONTACTED');
    expect(plan.excludedNonLandlords).toHaveLength(1);
  });

  it('derives property status and WARM promotion from landlord replies', () => {
    expect(derivePropertyStatusFromReply('Yes, available for rent now')).toEqual({
      statusUpdate: 'AVAILABLE_RENT',
      promoteToWarm: true,
    });
    expect(derivePropertyStatusFromReply('Rented until December')).toEqual({
      statusUpdate: 'RENTED',
      nextFollowUpDays: 90,
      promoteToWarm: false,
    });
    expect(derivePropertyStatusFromReply('Already sold last month')).toEqual({
      statusUpdate: 'SOLD_EXTERNAL',
      promoteToWarm: false,
    });
  });
});
