import type { NextFunction, Request, Response } from 'express';

export type ServerDataClassification = 'PUBLIC' | 'INTERNAL' | 'CONFIDENTIAL';

export const DATA_CLASSIFICATION_HEADER = 'X-Data-Classification' as const;
export const MD_APEX_ROLE = 'MD' as const;

interface AuthenticatedRequest extends Request {
  user?: {
    readonly role?: string;
    readonly id?: string;
  };
}

export function requireDataClassification(classification: ServerDataClassification) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    res.setHeader(DATA_CLASSIFICATION_HEADER, classification);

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
