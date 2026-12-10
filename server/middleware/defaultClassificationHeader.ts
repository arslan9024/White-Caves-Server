import type { NextFunction, Request, Response } from 'express';
import { CLASSIFICATION_HEADER } from './classificationGuard.js';

/**
 * AEG-051: Default classification header middleware.
 * Ensures every API response carries `X-Data-Classification` (defaulting to `INTERNAL`)
 * unless a route explicitly sets `PUBLIC` or `CONFIDENTIAL` via `requireClassification`.
 */
export function defaultClassificationHeader(
  _req: Request,
  res: Response,
  next: NextFunction
): void {
  if (!res.getHeader(CLASSIFICATION_HEADER)) {
    res.setHeader(CLASSIFICATION_HEADER, 'INTERNAL');
  }
  next();
}
