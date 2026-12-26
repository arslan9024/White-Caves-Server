import { describe, it, expect, vi } from 'vitest';
import { normalizePhoneDigits, validateWhatsAppRecipient } from './recipientValidator.fp.js';
import { FLEET_MASTER_PHONE_DIGITS } from '../fleet.constants.js';

describe('recipientValidator.fp (Point 53)', () => {
  it('normalizes UAE local 05x numbers to 9715x', () => {
    expect(normalizePhoneDigits('050 576 0056')).toBe(FLEET_MASTER_PHONE_DIGITS);
    expect(normalizePhoneDigits('+971-50-576-0056')).toBe(FLEET_MASTER_PHONE_DIGITS);
  });

  it('rejects unregistered numbers when getNumberId returns null', async () => {
    const client = { getNumberId: vi.fn().mockResolvedValue(null) };
    const res = await validateWhatsAppRecipient(client, '+971501234567');
    expect(res.valid).toBe(false);
    expect(res.reason).toBe('NOT_REGISTERED_ON_WHATSAPP');
  });

  it('returns serializedId when getNumberId succeeds', async () => {
    const client = { getNumberId: vi.fn().mockResolvedValue({ _serialized: '971501234567@c.us' }) };
    const res = await validateWhatsAppRecipient(client, '0501234567');
    expect(res.valid).toBe(true);
    expect(res.serializedId).toBe('971501234567@c.us');
  });
});
