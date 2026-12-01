/**
 * Public Privacy Masker (AEG-043-P / AEG-046 Pure FP)
 * Strictly strips doorNumber, plotNumber, sdNumber, municipalityNo, dewaPremiseNo,
 * dubaiRestOtp, and landlord personal contacts from all public DTOs, SSR HTML,
 * XML feeds, and outbound co-broker WhatsApp cards.
 */

const PRIVATE_KEYS = new Set([
  'doorNumber',
  'unitDoorNotation',
  'plotNumber',
  'sdNumber',
  'registrationNo',
  'municipalityNo',
  'municipalityNumber',
  'dewaPremiseNo',
  'dewaPremiseNumber',
  'dubaiRestOtp',
  'otpReference',
  'landlordId',
  'landlordProfileId',
  'ownerPhone',
  'primaryPhoneE164',
  'secondaryPhones',
  'whatsappPhoneE164',
  'ownerEmail',
]);

export function maskPublicPropertyDto<T extends Record<string, unknown>>(
  record: T
): Partial<T> {
  const sanitized: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(record)) {
    if (!PRIVATE_KEYS.has(key)) {
      sanitized[key] = value;
    }
  }
  return sanitized as Partial<T>;
}

export function maskPublicPropertyList<T extends Record<string, unknown>>(
  records: readonly T[]
): Array<Partial<T>> {
  return records.map(maskPublicPropertyDto);
}
