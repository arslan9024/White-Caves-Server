import { describe, it, expect, vi } from 'vitest';
import { dispatchWithDisconnectRecovery } from './chaosDisconnect.fp.js';

describe('chaosDisconnect.fp — WhatsApp Web Disconnect Fault Injection', () => {
  it('recovers from a mid-campaign socket disconnect by reconnecting and retrying once', async () => {
    const sendFn = vi
      .fn()
      .mockRejectedValueOnce(new Error('Socket closed unexpectedly'))
      .mockResolvedValueOnce('msg-recovered');
    const reconnectFn = vi.fn().mockResolvedValue(undefined);

    const res = await dispatchWithDisconnectRecovery(sendFn, reconnectFn);
    expect(reconnectFn).toHaveBeenCalledTimes(1);
    expect(sendFn).toHaveBeenCalledTimes(2);
    expect(res).toEqual({ ok: true, recovered: true, result: 'msg-recovered' });
  });
});
