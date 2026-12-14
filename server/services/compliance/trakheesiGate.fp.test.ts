import { describe, expect, it } from 'vitest';
import { applyTrakheesiGate } from './trakheesiGate.fp.js';

describe('trakheesiGate.fp', () => {
  const now = new Date('2026-12-15T00:00:00Z');

  it('blocks expired or missing permits and queues 90-day RERA renewal alerts', () => {
    const result = applyTrakheesiGate(
      [
        {
          id: 'p1',
          title: 'Active 120d',
          trakheesiPermitNo: 'TRK-1001',
          trakheesiExpiryDate: '2027-04-20T00:00:00Z',
        },
        {
          id: 'p2',
          title: 'Expiring 45d',
          trakheesiPermitNo: 'TRK-1002',
          trakheesiExpiryDate: '2027-01-29T00:00:00Z',
        },
        {
          id: 'p3',
          title: 'Expired',
          trakheesiPermitNo: 'TRK-1003',
          trakheesiExpiryDate: '2026-12-01T00:00:00Z',
        },
        {
          id: 'p4',
          title: 'Missing',
          trakheesiPermitNo: '',
        },
      ],
      now,
    );

    expect(result.eligible.map((x) => x.id)).toEqual(['p1', 'p2']);
    expect(result.blocked.map((x) => x.id)).toEqual(['p3', 'p4']);
    expect(result.morningBriefingAlerts).toHaveLength(3);
    expect(result.morningBriefingAlerts[0].reason).toBe('RERA_90_DAY_RENEWAL_DUE');
    expect(result.morningBriefingAlerts[1].reason).toBe('EXPIRED_PERMIT');
    expect(result.morningBriefingAlerts[2].reason).toBe('MISSING_PERMIT');
  });
});
