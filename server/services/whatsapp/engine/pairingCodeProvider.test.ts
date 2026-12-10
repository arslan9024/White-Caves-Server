import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  normalizePairingPhone,
  requestPairingCode,
  resetPairingRateLimitsForTest,
} from './pairingCodeProvider.js';

describe('pairingCodeProvider gates', () => {
  beforeEach(() => {
    resetPairingRateLimitsForTest();
  });

  it('normalizes phone format (strips +, spaces, dashes, and leading 00)', () => {
    expect(normalizePairingPhone('+971 50 576 0056')).toBe('971505760056');
    expect(normalizePairingPhone('00971-50-576-0056')).toBe('971505760056');
    expect(() => normalizePairingPhone('12345')).toThrow(/Phone format mismatch/);
  });

  it('rejects uninitialized or disconnected sessions', async () => {
    await expect(requestPairingCode({}, '971505760056')).rejects.toThrow(/Session not initialized/);
    await expect(
      requestPairingCode(
        { requestPairingCode: vi.fn(), getStatus: () => 'DISCONNECTED' },
        '971505760056',
      ),
    ).rejects.toThrow(/Session not initialized/);
  });

  it('enforces WhatsApp pairing-code rate limit (max 3 per 10 min)', async () => {
    const engine = {
      requestPairingCode: vi.fn().mockResolvedValue('ABCD-1234'),
      getStatus: () => 'AUTHENTICATING',
    };

    await requestPairingCode(engine, '+971 50 576 0056');
    await requestPairingCode(engine, '971505760056');
    await requestPairingCode(engine, '971505760056');

    await expect(requestPairingCode(engine, '971505760056')).rejects.toThrow(
      /WhatsApp rate limit/,
    );
    expect(engine.requestPairingCode).toHaveBeenCalledTimes(3);
  });
});
