import { describe, it, expect } from 'vitest';
import {
  isTransientSendError,
  selectHealthySimForCampaign,
  partitionTransientFailures,
} from './campaignSimGuard.fp.js';

describe('campaignSimGuard.fp', () => {
  it('classifies transient vs permanent send errors', () => {
    expect(isTransientSendError('Protocol error: Target closed')).toBe(true);
    expect(isTransientSendError('ETIMEDOUT while sending')).toBe(true);
    expect(isTransientSendError('Invalid phone number')).toBe(false);
  });

  it('selects first healthy active SIM', () => {
    const sim = selectHealthySimForCampaign([
      { id: 's1', phoneNumber: '+971500000001', status: 'DISCONNECTED', active: true },
      { id: 's2', phoneNumber: '+971500000002', status: 'CONNECTED', active: false },
      { id: 's3', phoneNumber: '+971500000003', status: 'CONNECTED', active: true },
    ]);
    expect(sim).toEqual({ id: 's3', phoneNumber: '+971500000003' });
  });

  it('partitions transient failures from permanent failures', () => {
    const { requeueable, permanent } = partitionTransientFailures([
      { id: '1', status: 'FAILED', error: 'ETIMEDOUT' },
      { id: '2', status: 'FAILED', error: 'Blocked by user' },
      { id: '3', status: 'SENT', error: null },
    ]);
    expect(requeueable.map((r) => r.id)).toEqual(['1']);
    expect(permanent.map((r) => r.id)).toEqual(['2', '3']);
  });
});
