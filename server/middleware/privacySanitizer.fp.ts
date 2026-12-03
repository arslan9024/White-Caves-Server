/**
 * AEG-043-P Global Privacy Sanitizer & Correlation ID Middleware (Pure FP)
 * Masks sensitive property/landlord identifiers in public responses and logs.
 */

import type { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';

export const SENSITIVE_AEG043_FIELDS = [
  'doorNumber',
  'plotNumber',
  'sdNumber',
  'municipalityNo',
  'dewaPremiseNo',
  'ownerPhone',
  'ownerEmail',
  'ownerName',
  'landlordPhone',
  'landlordEmail',
  'landlordName',
] as const;

export function maskSensitiveValue(value: unknown): string {
  if (value === null || value === undefined) return '[MASKED]';
  const str = String(value).trim();
  if (str.length <= 2) return '***';
  return `${str.slice(0, 2)}***${str.slice(-2)}`;
}

export function maskPhoneContact(value: unknown): string {
  return maskSensitiveValue(value);
}

export function sanitizePublicPayload<T>(payload: T, depth = 0): T {
  if (depth > 8 || payload === null || payload === undefined) return payload;
  if (Array.isArray(payload)) {
    return payload.map((item: any) => sanitizePublicPayload(item, depth + 1)) as unknown as T;
  }
  if (typeof payload === 'object' && !(payload instanceof Date)) {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(payload as Record<string, unknown>)) {
      if ((SENSITIVE_AEG043_FIELDS as readonly string[]).includes(key)) {
        out[key] = maskSensitiveValue(val);
      } else {
        out[key] = sanitizePublicPayload(val, depth + 1);
      }
    }
    return out as T;
  }
  return payload;
}

export function correlationIdMiddleware(req: Request, res: Response, next: NextFunction): void {
  const existing = req.headers['x-request-id'];
  const requestId =
    typeof existing === 'string' && existing.trim().length > 0
      ? existing.trim()
      : crypto.randomUUID();
  req.headers['x-request-id'] = requestId;
  res.setHeader('x-request-id', requestId);
  next();
}
