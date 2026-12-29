import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Dh2CampaignDispatcherService } from './dh2CampaignDispatcher.service';
import { simRateGovernor } from './simRateGovernor.service';

describe('Dh2CampaignDispatcherService', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('routes non-dryRun dispatches through simRateGovernor.dispatchThreeBubbles', async () => {
    const spy = vi.spyOn(simRateGovernor, 'dispatchThreeBubbles').mockResolvedValue({
      completed: true,
      abortedEarly: false,
      bubblesSent: 3,
      nextAvailableAt: new Date('2026-12-15T10:05:00Z'),
      reason: 'OK',
    });

    const dispatcher = new Dh2CampaignDispatcherService();
    const sendFn = vi.fn().mockResolvedValue({ ack: 1 });

    const res = await dispatcher.dispatchBatch(
      [{ leadId: 'lead-1', queueName: 'Vardon', phone: '+971501112223', messageText: 'Hi there' }],
      [{ phoneDigits: '971502223334', status: 'READY', remainingDailyQuota: 10, phoneNumber: '+971502223334' }],
      { dryRun: false, batchSize: 1, nowUtc: new Date('2026-12-15T08:00:00Z') },
      sendFn
    );

    expect(res.ok).toBe(true);
    expect(res.dispatchedCount).toBe(1);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0][0].phoneDigits).toBe('971502223334');
    expect(spy.mock.calls[0][0].jid).toBe('971501112223@c.us');
  });
});
