import type { Request, Response, NextFunction } from 'express';

const idempotencyCache = new Map<string, { statusCode: number; body: unknown; createdAt: number }>();
const CACHE_TTL_MS = 10 * 60_000;

/**
 * Idempotency-Key middleware for mutating endpoints (POST/PUT/PATCH).
 */
export function idempotencyKeyMiddleware(req: Request, res: Response, next: NextFunction): void {
  if (!['POST', 'PUT', 'PATCH'].includes(req.method)) {
    next();
    return;
  }

  const key = req.header('Idempotency-Key')?.trim();
  if (!key) {
    next();
    return;
  }

  const cacheKey = `${req.method}:${req.originalUrl}:${key}`;
  const now = Date.now();
  const cached = idempotencyCache.get(cacheKey);
  if (cached && now - cached.createdAt < CACHE_TTL_MS) {
    res.status(cached.statusCode).json(cached.body);
    return;
  }

  const originalJson = res.json.bind(res);
  res.json = ((body: unknown) => {
    idempotencyCache.set(cacheKey, {
      statusCode: res.statusCode || 200,
      body,
      createdAt: Date.now(),
    });
    return originalJson(body);
  }) as Response['json'];

  next();
}
