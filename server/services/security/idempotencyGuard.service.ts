/**
 * idempotencyGuard.service.ts — 24-Hour Idempotency-Key Guard (AEG-046)
 *
 * Deduplicates POST requests (public leads, campaign starts, deal closings)
 * using a 24-hour in-memory idempotency cache.
 */

import type { Request, Response, NextFunction } from 'express';

export const IDEMPOTENCY_TTL_24H_MS = 24 * 60 * 60 * 1000;

interface CachedResponse {
  statusCode: number;
  body: unknown;
  createdAt: number;
}

export class IdempotencyGuardService {
  private readonly cache = new Map<string, CachedResponse>();

  public get(cacheKey: string, now = Date.now()): CachedResponse | null {
    const entry = this.cache.get(cacheKey);
    if (!entry) return null;
    if (now - entry.createdAt >= IDEMPOTENCY_TTL_24H_MS) {
      this.cache.delete(cacheKey);
      return null;
    }
    return entry;
  }

  public set(cacheKey: string, statusCode: number, body: unknown, now = Date.now()): void {
    this.cache.set(cacheKey, { statusCode, body, createdAt: now });
  }

  public middleware() {
    return (req: Request, res: Response, next: NextFunction): void => {
      if (req.method !== 'POST') {
        next();
        return;
      }

      const key = req.header('Idempotency-Key')?.trim();
      if (!key) {
        next();
        return;
      }

      const cacheKey = `${req.method}:${req.originalUrl}:${key}`;
      const cached = this.get(cacheKey);
      if (cached) {
        res.status(cached.statusCode).json(cached.body);
        return;
      }

      const originalJson = res.json.bind(res);
      res.json = ((body: unknown) => {
        this.set(cacheKey, res.statusCode || 200, body);
        return originalJson(body);
      }) as Response['json'];

      next();
    };
  }
}

export const idempotencyGuardService = new IdempotencyGuardService();
