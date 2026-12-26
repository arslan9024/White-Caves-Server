import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
import { FLEET_MASTER_PHONE_DIGITS } from '../fleet.constants.js';
  normalizePairingPhone,
  requestPairingCode,
  resetPairingRateLimitsForTest,
} from './pairingCodeProvider.js';

describe('pairingCodeProvider gates', () => {
  beforeEach(() => {
    resetPairingRateLimitsForTest();
  });

  it('normalizes phone format (strips +, spaces, dashes, and leading 00)', () => {
    expect(normalizePairingPhone('+971 50 576 0056')).toBe(FLEET_MASTER_PHONE_DIGITS);
    expect(normalizePairingPhone('00971-50-576-0056')).toBe(FLEET_MASTER_PHONE_DIGITS);
    expect(() => normalizePairingPhone('12345')).toThrow(/Phone format mismatch/);
  });

  it('rejects uninitialized or disconnected sessions', async () => {
    await expect(requestPairingCode({}, FLEET_MASTER_PHONE_DIGITS)).rejects.toThrow(/Session not initialized/);
    await expect(
      requestPairingCode(
        { requestPairingCode: vi.fn(), getStatus: () => 'DISCONNECTED' },
        FLEET_MASTER_PHONE_DIGITS,
      ),
    ).rejects.toThrow(/Session not initialized/);
  });

  it('enforces WhatsApp pairing-code rate limit (max 3 per 10 min)', async () => {
    const engine = {
      requestPairingCode: vi.fn().mockResolvedValue('ABCD-1234'),
      getStatus: () => 'AUTHENTICATING',
    };

    await requestPairingCode(engine, '+971 50 576 0056');
    await requestPairingCode(engine, FLEET_MASTER_PHONE_DIGITS);
    await requestPairingCode(engine, FLEET_MASTER_PHONE_DIGITS);

    await expect(requestPairingCode(engine, FLEET_MASTER_PHONE_DIGITS)).rejects.toThrow(
      /WhatsApp rate limit/,
    );
    expect(engine.requestPairingCode).toHaveBeenCalledTimes(3);
  });
});
