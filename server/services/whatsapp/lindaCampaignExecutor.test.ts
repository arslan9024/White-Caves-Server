import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('./anti-ban/index.js', async (importOriginal) => {
  const mod = await importOriginal<typeof import('./anti-ban/index.js')>();
  return {
    ...mod,
    simulateTyping: vi.fn().mockResolvedValue(undefined),
  };
});

import { executeLindaOutreachHelper } from './lindaCampaignExecutor.js';
import { sendMessageCore } from './engine/whatsAppIncomingHandler.js';
import { FLEET_MASTER_PHONE_DIGITS } from './fleet.constants.js';

describe('lindaCampaignExecutor — Circuit Breaker & Primary Master Guard', () => {
  const prevPaused = process.env.LINDA_OUTREACH_PAUSED;

  beforeEach(() => {
    process.env.LINDA_OUTREACH_PAUSED = 'false';
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-02T10:00:00+04:00'));
  });

  afterEach(() => {
    vi.useRealTimers();
    if (prevPaused === undefined) delete process.env.LINDA_OUTREACH_PAUSED;
    else process.env.LINDA_OUTREACH_PAUSED = prevPaused;
    vi.restoreAllMocks();
  });

  it('trips circuit breaker after 3 consecutive 429/403 errors and halts campaign', async () => {
    const sendMessage = vi.fn().mockRejectedValue(new Error('HTTP 429 Too Many Requests'));
    const cooldownMap = new Map<string, number>();

    const mockPool = {
      listPoolAccounts: () => [
        { phoneNumber: '+971505760056', isConnected: true, hourlySent: 0, hourlyLimit: 18 },
        { phoneNumber: '+971553633595', isConnected: true, hourlySent: 0, hourlyLimit: 18 },
      ],
      findAccount: (phone: string) => ({ phoneNumber: phone, isConnected: true, hourlySent: 0, hourlyLimit: 18 }),
      getEngineForAccount: () => ({
        isConnected: () => true,
        isReady: () => true,
        sendMessage,
      }),
      rotator: {
        selectBestAccount: () => '+971553633595',
        recordSend: vi.fn(),
      },
      simErrorCooldownUntil: cooldownMap,
    };

    const result = await executeLindaOutreachHelper(mockPool, {
      campaignId: 'dh2-part1',
      checkpointId: `cp-${Date.now()}`,
      overrideQuietHours: true,
      skipSendDelay: true,
      scheduleCadence: false,
      recipients: [
        { phone: '+971501112233', ownerName: 'Owner 1' },
        { phone: '+971501112234', ownerName: 'Owner 2' },
        { phone: '+971501112235', ownerName: 'Owner 3' },
        { phone: '+971501112236', ownerName: 'Owner 4' },
      ],
    });

    expect(sendMessage).toHaveBeenCalledTimes(3);
    expect(cooldownMap.get('+971553633595')).toBeGreaterThan(Date.now());
    expect(result.plan.some((p) => p.status === 'circuit_breaker' && p.error === 'CIRCUIT_BREAKER_429_403')).toBe(true);
    // 4th recipient should not be attempted after circuit breaker trips
    expect(result.plan.filter((p) => p.status === 'error')).toHaveLength(3);
  }, 15_000);

  it('blocks cold outreach on Primary Master (+971505760056) at both executor and engine layers', async () => {
    const sendMessage = vi.fn().mockResolvedValue('msg-1');
    const mockPool = {
      listPoolAccounts: () => [
        { phoneNumber: '+971505760056', isConnected: true, hourlySent: 0, hourlyLimit: 18 },
      ],
      findAccount: (phone: string) => ({ phoneNumber: phone, isConnected: true, hourlySent: 0, hourlyLimit: 18 }),
      getEngineForAccount: () => ({
        isConnected: () => true,
        isReady: () => true,
        sendMessage,
      }),
      rotator: {
        selectBestAccount: () => '+971505760056',
        recordSend: vi.fn(),
      },
      simErrorCooldownUntil: new Map<string, number>(),
    };

    const result = await executeLindaOutreachHelper(mockPool, {
      campaignId: 'dh2-part1',
      checkpointId: `cp-pm-${Date.now()}`,
      overrideQuietHours: true,
      skipSendDelay: true,
      scheduleCadence: false,
      recipients: [{ phone: '+971501112239', ownerName: 'Owner PM' }],
    });

    expect(sendMessage).not.toHaveBeenCalled();
    expect(result.plan[0]?.error).toBe('PRIMARY_MASTER_COLD_OUTREACH_BLOCKED');

    await expect(
      sendMessageCore({ config: { clientId: FLEET_MASTER_PHONE_DIGITS }, sessionActive: true }, '+971501112239', 'Hello', { isColdOutreach: true })
    ).rejects.toThrow(/PRIMARY_MASTER_COLD_OUTREACH_BLOCKED/);
  });
});
