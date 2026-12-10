/**
 * Pre-Send Recipient Validator (Point 53 / AEG-042 / AEG-046)
 * Normalizes phone numbers and validates registration via client.getNumberId()
 * before sending cold outreach to prevent "Evaluation failed" and spam flags.
 */

export interface NumberIdClient {
  getNumberId?: (id: string) => Promise<{ _serialized: string } | null>;
}

export interface RecipientValidationResult {
  valid: boolean;
  normalizedDigits: string;
  serializedId: string | null;
  reason?: string;
}

export function normalizePhoneDigits(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.startsWith('00')) return digits.slice(2);
  if (digits.startsWith('05') && digits.length === 10) return `971${digits.slice(1)}`;
  return digits;
}

export async function validateWhatsAppRecipient(
  client: NumberIdClient | null | undefined,
  phone: string,
): Promise<RecipientValidationResult> {
  const normalizedDigits = normalizePhoneDigits(phone);
  if (normalizedDigits.length < 8 || normalizedDigits.length > 15) {
    return { valid: false, normalizedDigits, serializedId: null, reason: 'INVALID_PHONE_LENGTH' };
  }

  if (!client?.getNumberId) {
    return { valid: true, normalizedDigits, serializedId: `${normalizedDigits}@c.us`, reason: 'NO_GET_NUMBER_ID_SUPPORT' };
  }

  try {
    const numberId = await client.getNumberId(normalizedDigits);
    if (!numberId?._serialized) {
      return { valid: false, normalizedDigits, serializedId: null, reason: 'NOT_REGISTERED_ON_WHATSAPP' };
    }
    return { valid: true, normalizedDigits, serializedId: numberId._serialized };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return { valid: false, normalizedDigits, serializedId: null, reason: `VALIDATION_ERROR: ${msg}` };
  }
}
