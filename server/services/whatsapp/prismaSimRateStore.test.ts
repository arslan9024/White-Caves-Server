import { describe, it, expect, vi, beforeEach } from 'vitest';
import { PrismaSimRateStore } from './prismaSimRateStore';
import { SimRateGovernorService } from './simRateGovernor.service';
import { FLEET_MASTER_PHONE_DIGITS } from './fleet.constants.js';

describe('PrismaSimRateStore & SimRateGovernorService persistence', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('persists and restores cooldown and quota state across simulated restarts', async () => {
    const store = new PrismaSimRateStore();
    const governor1 = new SimRateGovernorService(store);
    const phoneDigits = `97150${String(Date.now()).slice(-7)}`;

    const completedAt = new Date('2026-12-15T10:00:00Z');
    const updated = await governor1.recordSequenceCompleted(phoneDigits, 'HUNTER', completedAt, 12345);

    expect(updated.sentThisHour).toBe(1);
    expect(updated.sentToday).toBe(1);
    expect(updated.nextAvailableAt).not.toBeNull();

    // Simulate server restart with a fresh governor instance backed by the same store
    const governor2 = new SimRateGovernorService(store);
    const restored = await store.load(phoneDigits);
    expect(restored?.sentThisHour).toBe(1);
    expect(restored?.sentToday).toBe(1);
    expect(restored?.nextAvailableAt?.getTime()).toBe(updated.nextAvailableAt?.getTime());
    await governor2.canDispatch(phoneDigits, 'HUNTER', new Date('2026-12-15T10:00:10Z'));
  }, 15_000);

  it('blocks MASTER cold-blast outreach', async () => {
    const store = new PrismaSimRateStore();
    const governor = new SimRateGovernorService(store);

    const result = await governor.dispatchThreeBubbles({
      phoneDigits: FLEET_MASTER_PHONE_DIGITS,
      tier: 'MASTER',
      phoneNumber: '+971505760056',
      jid: '971501234567@c.us',
      payload: { leadName: 'Ali', clusterName: 'Vardon' },
      transport: {
        sendStateTyping: vi.fn(),
        sendMessage: vi.fn(),
        hasLeadRepliedSince: vi.fn().mockResolvedValue(false),
      },
    });

    expect(result.completed).toBe(false);
    expect(result.bubblesSent).toBe(0);
    expect(result.reason).toContain('MASTER_COLD_CAMPAIGN_BLOCKED');
    expect(result.reason).not.toContain(FLEET_MASTER_PHONE_DIGITS);
  }, 15_000);
});
