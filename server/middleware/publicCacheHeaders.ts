/**
 * Public Property ETag & Cache-Control Middleware (Fix 64)
 */
import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';

export function publicCacheHeaders(maxAgeSeconds = 60) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const origJson = res.json.bind(res);
    res.json = (body: unknown) => {
      const payload = JSON.stringify(body ?? {});
      const etag = `"${crypto.createHash('sha1').update(payload).digest('hex')}"`;
      res.setHeader('Cache-Control', `public, max-age=${maxAgeSeconds}, stale-while-revalidate=${maxAgeSeconds * 2}`);
      res.setHeader('ETag', etag);
      if (req.headers['if-none-match'] === etag) {
        return res.status(304).end();
      }
      return origJson(body);
    };
    next();
  };
}
