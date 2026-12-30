import type { NextFunction, Request, Response } from 'express';
import { resolveDataClassification } from './dataClassification.fp.js';

export type ServerDataClassification = 'PUBLIC' | 'INTERNAL' | 'CONFIDENTIAL';

export const DATA_CLASSIFICATION_HEADER = 'X-Data-Classification' as const;
export const MD_APEX_ROLE = 'MD' as const;

export function requireDataClassification(classification: ServerDataClassification) {
  return (req: Request, res: Response, next: NextFunction): void => {
    res.setHeader(DATA_CLASSIFICATION_HEADER, classification);

    if (classification === 'INTERNAL' && !req.user) {
      res.status(401).json({
        ok: false,
        status: 'UNAUTHENTICATED_INTERNAL',
        error: 'Authentication required for INTERNAL resource',
      });
      return;
    }

    if (classification === 'CONFIDENTIAL') {
      const role = req.user?.role?.toUpperCase();
      if (role !== MD_APEX_ROLE) {
        res.status(403).json({
          ok: false,
          status: 'FORBIDDEN_CONFIDENTIAL',
          error: 'CONFIDENTIAL resource restricted to MD-01',
        });
        return;
      }
    }

    next();
  };
}

/**
 * 3. Global matrix-driven middleware: resolves classification from DATA_CLASSIFICATION_MATRIX
 * and enforces fail-closed access control + X-Data-Classification header.
 */
export function enforceDataClassificationMatrix() {
  return (req: Request, res: Response, next: NextFunction): void => {
    const classification = resolveDataClassification(req.method, req.originalUrl || req.path);
    requireDataClassification(classification)(req, res, next);
  };
}
