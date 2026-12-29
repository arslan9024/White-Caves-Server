/**
 * Pure FP Fault Taxonomy & PII Masking Codecs (AEG-043-P, AEG-046)
 */

export type WhatsAppFaultCode =
  | 'SESSION_INVALIDATED'
  | 'BROWSER_CRASH'
  | 'STALE_HEARTBEAT'
  | 'LOCK_CONFLICT';

export interface MaskedFaultPayload {
  phoneDigits: string;
  maskedPhone: string | null;
  faultCode?: WhatsAppFaultCode;
  requiresRelink?: boolean;
  message?: string;
  timestamp: string;
}

const INVALIDATION_TOKENS = [
  'LOGOUT',
  'UNPAIRED',
  'CONFLICT',
  'SECURITY_CHECK',
  'DEVICE_REMOVED',
  '401',
] as const;

const LOCK_TOKENS = [
  'SINGLETONLOCK',
  'SINGLETONCOOKIE',
  'SINGLETONSOCKET',
  'EPERM',
  'EBUSY',
  'LOCK',
  'ALREADY RUNNING',
] as const;

const HEARTBEAT_TOKENS = ['STALE_HEARTBEAT', 'HEARTBEAT_TIMEOUT', 'PING_TIMEOUT'] as const;

/**
 * Pure classifier mapping disconnect reason / error into a canonical WhatsAppFaultCode.
 */
export function classifyDisconnectReason(
  reason: string | number,
  err?: Error,
): WhatsAppFaultCode {
  const normalized = `${String(reason)} ${err?.name ?? ''} ${err?.message ?? ''}`.toUpperCase();

  if (INVALIDATION_TOKENS.some((token) => normalized.includes(token))) {
    return 'SESSION_INVALIDATED';
  }
  if (LOCK_TOKENS.some((token) => normalized.includes(token))) {
    return 'LOCK_CONFLICT';
  }
  if (HEARTBEAT_TOKENS.some((token) => normalized.includes(token))) {
    return 'STALE_HEARTBEAT';
  }
  return 'BROWSER_CRASH';
}

/**
 * Masks phone numbers (***XXXX) and strips sensitive paths/tokens per AEG-043-P.
 */
export function maskPhoneNumber(rawPhone?: string | null): string | null {
  if (!rawPhone) return null;
  const digits = rawPhone.replace(/\D/g, '');
  if (digits.length < 4) return '***';
  return `***${digits.slice(-4)}`;
}

/**
 * Strips Windows/POSIX session paths and bearer/auth tokens from diagnostic strings.
 */
export function sanitizeFaultMessage(rawMessage?: string): string | undefined {
  if (!rawMessage) return undefined;
  return rawMessage
    .replace(/[A-Za-z]:\\[^\s'"]+/g, '[REDACTED_PATH]')
    .replace(/\/[^\s'"]*\.wwebjs_auth[^\s'"]*/g, '[REDACTED_PATH]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED_TOKEN]');
}

/**
 * Produces a PII-safe fault payload for Socket.IO and REST telemetry.
 */
export function maskFaultPayload(
  phoneDigits: string,
  rawPhone?: string | null,
  extras?: Partial<Omit<MaskedFaultPayload, 'phoneDigits' | 'maskedPhone' | 'timestamp'>>,
  timestampIso: string = '',
): MaskedFaultPayload {
  return {
    phoneDigits,
    maskedPhone: maskPhoneNumber(rawPhone),
    faultCode: extras?.faultCode,
    requiresRelink: extras?.requiresRelink,
    message: sanitizeFaultMessage(extras?.message),
    timestamp: timestampIso,
  };
}
