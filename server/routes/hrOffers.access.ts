/**
 * hrOffers.access.ts — Fail-Closed RBAC & AEG-051 Classification Middleware
 */

import type { Request, Response, NextFunction } from 'express';
import { DATA_CLASSIFICATION_HEADER } from '../../src/middleware/dataClassification.js';

export type HrOfferAccessLevel = 'read' | 'write' | 'approve';

const READ_ROLES = new Set(['hr', 'hiring_manager', 'executive', 'md', 'admin', 'super_admin']);
const WRITE_ROLES = new Set(['hr', 'executive', 'md', 'admin', 'super_admin']);
const APPROVE_ROLES = new Set(['executive', 'md', 'admin', 'super_admin']);

function getAllowedRoles(level: HrOfferAccessLevel): Set<string> {
  if (level === 'approve') return APPROVE_ROLES;
  if (level === 'write') return WRITE_ROLES;
  return READ_ROLES;
}

export function requireHrOfferAccess(level: HrOfferAccessLevel = 'read') {
  return (req: Request, res: Response, next: NextFunction): void => {
    res.setHeader(DATA_CLASSIFICATION_HEADER, 'CONFIDENTIAL');

    const user = (req as Request & { user?: { id?: string; role?: string } }).user;
    const role = (user?.role || '').toString().trim().toLowerCase();

    if (!user || !role) {
      res.status(401).json({
        success: false,
        error: 'Authentication required for Floor 3 HR Job Offer endpoints.',
      });
      return;
    }

    const allowed = getAllowedRoles(level);
    if (!allowed.has(role)) {
      res.status(403).json({
        success: false,
        error: `Insufficient role (${role}) for HR Job Offer ${level} operation.`,
      });
      return;
    }

    next();
  };
}
