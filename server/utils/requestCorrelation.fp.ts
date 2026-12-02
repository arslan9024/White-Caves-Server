import crypto from 'crypto';

export function resolveRequestId(incomingHeader?: string | string[]): string {
  const raw = Array.isArray(incomingHeader) ? incomingHeader[0] : incomingHeader;
  const trimmed = String(raw ?? '').trim();
  return trimmed || `req_${crypto.randomUUID().slice(0, 12)}`;
}
