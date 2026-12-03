/**
 * recruitment.access.js — RBAC middleware for recruitment routes
 * Extracted from recruitment.js (Single Purpose File decomposition)
 */
import {
  RECRUITMENT_READ_ROLES,
  RECRUITMENT_WRITE_ROLES,
  RECRUITMENT_MANAGER_REVIEW_ROLES,
} from './recruitment.context.js';

export function requireRecruitmentAccess(level = 'read') {
  return (req: any, res: any, next: any) => {
    // Keep backward compatibility in environments where auth is not wired yet.
    if (process.env.RECRUITMENT_AUTH_MODE !== 'enforced') {
      return next();
    }

    // Never trust client header if user is verified via JWT/session
    const userRole = (req.user?.role || (req.user ? '' : req.headers['x-user-role']) || '').toString().trim().toLowerCase();

    if (!req.user && req.headers['x-user-role']) {
      return res.status(401).json({
        error: 'Spoofed unauthenticated role headers are rejected',
      });
    }

    if (!userRole) {
      return res.status(401).json({
        error: 'Authentication required for recruitment routes',
      });
    }

    const allowedRoles = level === 'write' ? RECRUITMENT_WRITE_ROLES : RECRUITMENT_READ_ROLES;
    if (!allowedRoles.includes(userRole)) {
      return res.status(403).json({
        error: `Recruitment ${level} access denied for role: ${userRole}`,
      });
    }

    req.recruitmentAccess = { role: userRole, level };
    return next();
  };
}

export function requireManagerReviewAccess() {
  return (req: any, res: any, next: any) => {
    if (process.env.RECRUITMENT_AUTH_MODE !== 'enforced') {
      return next();
    }

    if (!req.user && req.headers['x-user-role']) {
      return res.status(401).json({
        error: 'Spoofed unauthenticated role headers are rejected',
      });
    }

    const userRole = (req.user?.role || '').toString().trim().toLowerCase();

    if (!userRole) {
      return res.status(401).json({
        error: 'Authentication required for manager review routes',
      });
    }

    if (!RECRUITMENT_MANAGER_REVIEW_ROLES.includes(userRole)) {
      return res.status(403).json({
        error: `Manager review access denied for role: ${userRole}`,
      });
    }

    req.recruitmentAccess = { role: userRole, level: 'manager_review' };
    return next();
  };
}
