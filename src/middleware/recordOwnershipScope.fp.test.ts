import { describe, expect, it } from 'vitest';
import {
  isRecordOwnedByActor,
  scopeRecordsToActor,
  stripAeg043pFields,
} from './recordOwnershipScope.fp.js';

describe('recordOwnershipScope.fp', () => {
  const records = [
    { id: 'r1', captainId: 'jerry-1', doorNumber: '101', ownerMobile: '+971500000001' },
    { id: 'r2', agentId: 'agent-1', plotNumber: 'P-9', dewaPremiseNo: 'D-88' },
    { id: 'r3', landlordId: 'll-1', sdNumber: 'SD-1', municipalityNo: 'M-2' },
    { id: 'r4', tenantId: 'ten-1', assignedToId: 'jerry-1' },
  ];

  it('scopes captain (Jerry) to records where captainId or assignedToId matches', () => {
    const scoped = scopeRecordsToActor({ id: 'jerry-1', role: 'CAPTAIN' }, records);
    expect(scoped.map(r => r.id)).toEqual(['r1', 'r4']);
  });

  it('scopes agent, landlord, and tenant to their own records only', () => {
    expect(scopeRecordsToActor({ id: 'agent-1', role: 'AGENT' }, records).map(r => r.id)).toEqual(['r2']);
    expect(scopeRecordsToActor({ id: 'll-1', role: 'LANDLORD' }, records).map(r => r.id)).toEqual(['r3']);
    expect(scopeRecordsToActor({ id: 'ten-1', role: 'TENANT' }, records).map(r => r.id)).toEqual(['r4']);
  });

  it('allows MD to see all records and rejects unknown roles', () => {
    expect(scopeRecordsToActor({ id: 'md-1', role: 'MD' }, records)).toHaveLength(4);
    expect(isRecordOwnedByActor({ id: 'x', role: 'GUEST' }, records[0])).toBe(false);
  });

  it('strips AEG-043-P fields for non-MD actors and preserves them for MD', () => {
    const payload = {
      id: 'p1',
      title: 'Marina Gate',
      doorNumber: '1204',
      plotNumber: 'PL-42',
      sdNumber: 'SD-99',
      municipalityNo: 'MUN-7',
      dewaPremiseNo: 'DEWA-123',
      ownerMobile: '+971501234567',
    };

    const stripped = stripAeg043pFields({ id: 'jerry-1', role: 'CAPTAIN' }, payload);
    expect(stripped).toEqual({ id: 'p1', title: 'Marina Gate' });

    const mdView = stripAeg043pFields({ id: 'md-1', role: 'MD' }, payload);
    expect(mdView).toEqual(payload);
  });
});
