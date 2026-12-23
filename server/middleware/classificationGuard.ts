import type { NextFunction, Request, Response } from 'express';
import {
  type DataClassification,
  hasRequiredClearance,
  resolveMaxClearance,
} from '../services/security/classificationPolicy.fp';

export const CLASSIFICATION_HEADER = 'X-Data-Classification';

export function setClassificationHeader(res: Response, tier: DataClassification): void {
  res.setHeader(CLASSIFICATION_HEADER, tier);
}

export interface ClassifiedRequest extends Request {
  dataClassification?: DataClassification;
}

/**
 * AEG-051: Express middleware enforcing 3-Tier Need-to-Know classification.
 * - Sets X-Data-Classification response header.
 * - Returns 403 Forbidden if viewer lacks required clearance.
 * - Emits structured audit log whenever CONFIDENTIAL data is accessed.
 */
export function requireClassification(requiredTier: DataClassification) {
  return (req: ClassifiedRequest, res: Response, next: NextFunction): void => {
    res.setHeader(CLASSIFICATION_HEADER, requiredTier);
    req.dataClassification = requiredTier;

    if (requiredTier === 'PUBLIC') {
      next();
      return;
    }

    const viewer = req.user ?? null;
    if (!hasRequiredClearance(viewer, requiredTier)) {
      res.status(403).json({
        error: 'Forbidden',
        code: 'AEG_051_INSUFFICIENT_CLEARANCE',
        requiredClassification: requiredTier,
        viewerClearance: resolveMaxClearance(viewer),
      });
      return;
    }

    if (requiredTier === 'CONFIDENTIAL') {
      console.info(
        JSON.stringify({
          event: 'AEG_051_CONFIDENTIAL_ACCESS',
          actorId: viewer?.id ?? 'unknown',
          role: viewer?.role ?? 'unknown',
          method: req.method,
          path: req.originalUrl || req.url,
          timestamp: new Date().toISOString(),
        })
      );
    }

    next();
  };
}
