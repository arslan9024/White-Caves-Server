import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { EventEmitter } from 'events';
import { WhatsAppEngine } from '../services/whatsapp/engine/whatsAppEngineCore.js';
import { WhatsAppEngineStatus } from '../services/whatsapp/engine/whatsAppEngineTypes.js';

describe('WhatsAppEngine fail-fast on rate-limit/ban/auth_failure', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('halts reconnect loop and sets PAIRING_REQUIRED on 401/logout auth_failure', () => {
    const engine = new WhatsAppEngine({
      clientId: 'test-wa-auth-fail',
      autoRestart: true,
      reconnectDelay: 1000,
    });
    const fakeClient = new EventEmitter();
    (engine as any).setupEventListeners(fakeClient);
    const reconnectSpy = vi.spyOn(engine as any, 'attemptReconnect');

    fakeClient.emit('auth_failure', '401 logged out from device');

    expect(engine.getStatus()).toBe(WhatsAppEngineStatus.UNPAIRED);
    expect(reconnectSpy).not.toHaveBeenCalled();
  });

  it('halts reconnect loop and sets PAIRING_REQUIRED on 401/logout disconnected', () => {
    const engine = new WhatsAppEngine({
      clientId: 'test-wa-disc-401',
      autoRestart: true,
      reconnectDelay: 1000,
    });
    const fakeClient = new EventEmitter();
    (engine as any).setupEventListeners(fakeClient);
    const reconnectSpy = vi.spyOn(engine as any, 'attemptReconnect');

    fakeClient.emit('disconnected', 'unpaired_401');

    expect(engine.getStatus()).toBe(WhatsAppEngineStatus.UNPAIRED);
    expect(reconnectSpy).not.toHaveBeenCalled();
  });

  it.each([
    ['Too many attempts, please try again later', WhatsAppEngineStatus.ERROR],
    ['rate_limit exceeded', WhatsAppEngineStatus.ERROR],
    ['Account banned by WhatsApp', WhatsAppEngineStatus.ERROR],
    ['auth_failure during handshake', WhatsAppEngineStatus.UNPAIRED],
  ])('halts reconnect loop (fail-fast) when initialize throws "%s"', async (errMsg, expectedStatus) => {
    const engine = new WhatsAppEngine({
      clientId: 'test-wa-ratelimit',
      autoRestart: true,
      reconnectDelay: 100,
      maxReconnectAttempts: 5,
    });

    const initSpy = vi.spyOn(engine, 'initialize').mockRejectedValue(new Error(errMsg));
    const reconnectSpy = vi.spyOn(engine as any, 'attemptReconnect');

    await (engine as any).attemptReconnect();
    expect(reconnectSpy).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(1000);

    expect(initSpy).toHaveBeenCalledTimes(1);
    expect(engine.getStatus()).toBe(expectedStatus);
    // Should NOT have called attemptReconnect a second time
    expect(reconnectSpy).toHaveBeenCalledTimes(1);
  });
});
