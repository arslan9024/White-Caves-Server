// server/middleware/mdFounderGuard.ts (< 350 lines | AEG-042, AEG-051)
import type { NextFunction, Request, Response } from 'express';
import { setClassificationHeader } from './classificationGuard.js';
import { isMdFounderUser, type MdFounderPrincipal } from './mdFounderGuard.fp.js';

/**
 * 1.1 Express middleware enforcing Tier-3 CONFIDENTIAL_MD_ONLY access
 * (`role === 'MANAGING_DIRECTOR'` AND `MD_FOUNDER_EMAIL` allowlist).
 */
export function requireMdFounder(req: Request, res: Response, next: NextFunction): void {
  setClassificationHeader(res, 'CONFIDENTIAL');
  const user = (req as Request & { user?: MdFounderPrincipal }).user;
  const decision = isMdFounderUser(user);

  if (!decision.allowed) {
    res.status(decision.statusCode).json({
      ok: false,
      error: decision.reason ?? 'Forbidden: Managing Director founder clearance required',
    });
    return;
  }

  next();
}
