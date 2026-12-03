import type { NextFunction, Request, Response } from 'express';

const PII_KEYS = new Set([
  'doorNumber',
  'plotNumber',
  'sdNumber',
  'municipalityNo',
  'dewaPremiseNo',
  'landlordPhone',
  'landlordEmail',
  'ownerPhone',
  'ownerEmail',
  'phone',
  'mobile',
]);

const idempotencyCache = new Map<string, { status: number; body: unknown; expiresAt: number }>();
const IDEMPOTENCY_TTL_MS = 10 * 60 * 1000;

/**
 * AEG-043-P: Redacts sensitive property & landlord PII fields from loggable objects.
 */
export function redactPiiPayload(input: unknown): unknown {
  if (Array.isArray(input)) {
    return input.map((item: any) => redactPiiPayload(item));
  }
  if (input && typeof input === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(input as Record<string, unknown>)) {
      if (PII_KEYS.has(key) && val !== undefined && val !== null) {
        out[key] = '[REDACTED_AEG_043_P]';
      } else {
        out[key] = redactPiiPayload(val);
      }
    }
    return out;
  }
  return input;
}

/**
 * AEG-043-P HTTP log redaction middleware.
 * Attaches `req.sanitizedBody` for safe logging without mutating `req.body`.
 */
export function piiLogRedactionMiddleware(req: Request, _res: Response, next: NextFunction): void {
  if (req.body && typeof req.body === 'object') {
    (req as Request & { sanitizedBody?: unknown }).sanitizedBody = redactPiiPayload(req.body);
  }
  next();
}

/**
 * Idempotency-Key protection for POST lead, viewing, and campaign creation endpoints.
 */
export function idempotencyKeyMiddleware(req: Request, res: Response, next: NextFunction): void {
  if (req.method !== 'POST') {
    next();
    return;
  }
  const key = req.header('Idempotency-Key') || req.header('idempotency-key');
  if (!key) {
    next();
    return;
  }
  const cacheKey = `${req.originalUrl}:${key.trim()}`;
  const existing = idempotencyCache.get(cacheKey);
  if (existing && existing.expiresAt > Date.now()) {
    res.setHeader('X-Idempotency-Replayed', 'true');
    res.status(existing.status).json(existing.body);
    return;
  }
  const originalJson = res.json.bind(res);
  res.json = ((body: unknown) => {
    idempotencyCache.set(cacheKey, {
      status: res.statusCode || 200,
      body,
      expiresAt: Date.now() + IDEMPOTENCY_TTL_MS,
    });
    return originalJson(body);
  }) as Response['json'];
  next();
}
