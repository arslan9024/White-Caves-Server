import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { broadcastMessageCore, sendMessageCore } from './whatsAppOutboundCore.js';
import { FLEET_MASTER_PHONE_DIGITS } from '../fleet.constants.js';

const mockBridge = vi.hoisted(() => ({
  isIsolatedWorkerMode: vi.fn(() => false),
  callWorkerRpc: vi.fn(),
}));

const mockValidator = vi.hoisted(() => ({
  validateWhatsAppRecipient: vi.fn(),
}));

vi.mock('../worker/lindaWorkerBridge.js', () => mockBridge);
vi.mock('./recipientValidator.fp.js', () => mockValidator);

describe('whatsAppOutboundCore', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-17T08:00:00.000Z')); // 12:00 GST (outside NIGHT_QUIET_HOURS)
    mockBridge.isIsolatedWorkerMode.mockReturnValue(false);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('blocks cold outreach from primary master SIM +971505760056', async () => {
    const engine = { config: { clientId: FLEET_MASTER_PHONE_DIGITS } };
    await expect(
      sendMessageCore(engine, '+971501112233', 'Hello', { isColdOutreach: true })
    ).rejects.toThrow('PRIMARY_MASTER_COLD_OUTREACH_BLOCKED');
  });

  it('sends via worker RPC in isolated worker mode and emits message_sent', async () => {
    mockBridge.isIsolatedWorkerMode.mockReturnValue(true);
    mockBridge.callWorkerRpc.mockResolvedValue('rpc-msg-1');
    const emit = vi.fn();
    const engine = {
      config: { clientId: '971505110636' },
      sessionActive: true,
      messagesSent: 0,
      emit,
    };

    const id = await sendMessageCore(engine, '+971501112233', 'Hi there');
    expect(id).toBe('rpc-msg-1');
    expect(engine.messagesSent).toBe(1);
    expect(emit).toHaveBeenCalledWith(
      'message_sent',
      expect.objectContaining({ to: '+971501112233', messageId: 'rpc-msg-1' })
    );
  });

  it('validates recipient for cold outreach and rejects invalid recipients', async () => {
    mockValidator.validateWhatsAppRecipient.mockResolvedValue({
      valid: false,
      reason: 'NOT_REGISTERED_ON_WHATSAPP',
    });
    const engine = {
      config: { clientId: '971563616136' },
      sessionActive: true,
      client: { sendMessage: vi.fn() },
      messagesSent: 0,
      emit: vi.fn(),
    };

    await expect(
      sendMessageCore(engine, '+971501112233', 'Hello', { isColdOutreach: true })
    ).rejects.toThrow('RECIPIENT_INVALID: NOT_REGISTERED_ON_WHATSAPP');
    expect(engine.client.sendMessage).not.toHaveBeenCalled();
  });

  it('sends message locally when session is active', async () => {
    const emit = vi.fn();
    const engine = {
      config: { clientId: '971563616136' },
      sessionActive: true,
      client: {
        sendMessage: vi.fn().mockResolvedValue({ id: { id: 'wa-msg-42' } }),
      },
      messagesSent: 2,
      emit,
    };

    const id = await sendMessageCore(engine, '+971501112233', 'Test message');
    expect(id).toBe('wa-msg-42');
    expect(engine.messagesSent).toBe(3);
    expect(emit).toHaveBeenCalledTimes(1);
  });

  it('records per-recipient success and error in broadcastMessageCore', async () => {
    vi.useFakeTimers();
    const engine = {
      sendMessage: vi
        .fn()
        .mockResolvedValueOnce('id-1')
        .mockRejectedValueOnce(new Error('send failed')),
    };

    const promise = broadcastMessageCore(engine, ['+971501111111', '+971502222222'], 'Broadcast');
    await vi.runAllTimersAsync();
    const results = await promise;
    vi.useRealTimers();

    expect(results).toEqual([
      { phone: '+971501111111', messageId: 'id-1' },
      { phone: '+971502222222', error: 'send failed' },
    ]);
  });
});
