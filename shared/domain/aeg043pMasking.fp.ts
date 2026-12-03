/**
 * aeg043pMasking.fp.ts — Pure FP module (AEG-043-P / AEG-046)
 *
 * Canonical single source of truth for AEG-043-P privacy protection.
 * Never expose doorNumber, plotNumber, sdNumber, municipalityNo, dewaPremiseNo,
 * OTPs, or landlord personal contacts on public routes, SSR pages, XML feeds,
 * or outbound WhatsApp/co-broker blasts.
 */

export const AEG043P_PRIVATE_FIELD_LIST = [
  'doorNumber',
  'unitNumber',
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
  'landlordName',
  'landlordPhone',
  'landlordEmail',
  'landlordWhatsapp',
  'ownerName',
  'ownerPhone',
  'ownerEmail',
  'ownerContact',
  'ownerContacts',
  'primaryPhoneE164',
  'secondaryPhones',
  'whatsappPhoneE164',
  'bankAccount',
  'iban',
] as const;

export type Aeg043pPrivateField = (typeof AEG043P_PRIVATE_FIELD_LIST)[number];

export const AEG043P_PRIVATE_KEYS: ReadonlySet<string> = new Set<string>(
  AEG043P_PRIVATE_FIELD_LIST
);

const LOWER_PRIVATE_KEYS: ReadonlySet<string> = new Set<string>(
  AEG043P_PRIVATE_FIELD_LIST.map((k) => k.toLowerCase())
);

/**
 * Strip AEG-043-P private keys from a public property/unit DTO (recursive on plain objects/arrays).
 */
export function maskPublicPropertyDto<T extends Record<string, unknown>>(
  record: T
): Partial<T> {
  const sanitized: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(record)) {
    if (AEG043P_PRIVATE_KEYS.has(key) || LOWER_PRIVATE_KEYS.has(key.toLowerCase())) {
      continue;
    }
    if (Array.isArray(value)) {
      sanitized[key] = value.map((item) =>
        item && typeof item === 'object' && !(item instanceof Date)
          ? maskPublicPropertyDto(item as Record<string, unknown>)
          : item
      );
    } else if (value && typeof value === 'object' && !(value instanceof Date)) {
      sanitized[key] = maskPublicPropertyDto(value as Record<string, unknown>);
    } else {
      sanitized[key] = value;
    }
  }
  return sanitized as Partial<T>;
}

export function maskPublicPropertyList<T extends Record<string, unknown>>(
  records: readonly T[]
): Array<Partial<T>> {
  return records.map((rec) => maskPublicPropertyDto(rec));
}

/**
 * Redact PII keys in-place with a redaction marker (for HTTP/CLI structured logs).
 */
export function redactAeg043pPayload(
  input: unknown,
  marker = '[REDACTED_AEG_043_P]'
): unknown {
  if (Array.isArray(input)) {
    return input.map((item) => redactAeg043pPayload(item, marker));
  }
  if (input && typeof input === 'object' && !(input instanceof Date)) {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(input as Record<string, unknown>)) {
      const lower = key.toLowerCase();
      if (
        (AEG043P_PRIVATE_KEYS.has(key) ||
          LOWER_PRIVATE_KEYS.has(lower) ||
          lower === 'phone' ||
          lower === 'mobile') &&
        val !== undefined &&
        val !== null
      ) {
        out[key] = marker;
      } else {
        out[key] = redactAeg043pPayload(val, marker);
      }
    }
    return out;
  }
  return input;
}

/**
 * Mask free-form outbound / log text against accidental unit/plot/DEWA/phone leakage.
 */
export function sanitizeListingText(rawText: string): string {
  if (!rawText) return '';
  return rawText
    .replace(
      /\b(doorNumber|plotNumber|sdNumber|municipalityNo|dewaPremiseNo|landlordPhone|ownerPhone)\s*[:=]\s*([^\s,;]+)/gi,
      (_m, key: string) => `${key}=[REDACTED]`
    )
    .replace(
      /\b(villa|unit|plot|door|flat|townhouse)\s*#?\s*([a-z0-9-]+)\b/gi,
      (_m, label: string, token: string) => {
        if (/^(for|in|at|with|view|type|near|available|leased|reserved)$/i.test(token)) {
          return `${label} ${token}`;
        }
        return `${label} [REDACTED]`;
      }
    )
    .replace(/#\s*\d+[a-z]?/gi, '#[REDACTED]')
    .trim();
}

/**
 * Assert whether an object contains zero AEG-043-P private keys (recursive).
 */
export function findExposedAeg043pFields(input: unknown, prefix = ''): string[] {
  const leaks: string[] = [];
  if (Array.isArray(input)) {
    input.forEach((item, idx) => {
      leaks.push(...findExposedAeg043pFields(item, `${prefix}[${idx}]`));
    });
    return leaks;
  }
  if (input && typeof input === 'object' && !(input instanceof Date)) {
    for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
      const pathKey = prefix ? `${prefix}.${key}` : key;
      if (
        (AEG043P_PRIVATE_KEYS.has(key) || LOWER_PRIVATE_KEYS.has(key.toLowerCase())) &&
        value !== undefined
      ) {
        leaks.push(pathKey);
      } else {
        leaks.push(...findExposedAeg043pFields(value, pathKey));
      }
    }
  }
  return leaks;
}
