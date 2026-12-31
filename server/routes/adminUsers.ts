import { Router, Request, Response } from 'express';
import { prisma } from '../database.js';
import { requireRole } from '../middleware/auth.js';

export const adminUsersRouter = Router();

const ALLOWED_STAFF_ROLES = new Set([
  'CAPTAIN',
  'ACTING_CAPTAIN',
  'SQUAD_CAPTAIN',
  'HUNTER',
  'LEAD_HUNTER',
  'AGENT',
  'EMPLOYEE',
  'TEAM_LEADER',
  'ASSISTANT_MANAGER',
  'MANAGER',
  'DIRECTOR',
]);

interface StaffInviteInput {
  email: string;
  name: string;
  role: string;
  department?: string;
  phone?: string;
}

/**
 * POST /api/admin/users/invite
 * MD-only endpoint to pre-create or bulk-import up to 100 staff accounts
 * (e.g. CAPTAIN, ACTING_CAPTAIN, AGENT, HUNTER, EMPLOYEE) so they can
 * immediately sign in with Google on employee.whitecaves.com.
 */
adminUsersRouter.post(
  '/invite',
  requireRole('MANAGING_DIRECTOR'),
  async (req: Request, res: Response): Promise<void> => {
    const rawList: unknown[] = Array.isArray(req.body?.users)
      ? req.body.users
      : req.body?.email
        ? [req.body]
        : [];

    if (rawList.length === 0 || rawList.length > 100) {
      res.status(400).json({
        success: false,
        error: 'Provide between 1 and 100 staff records in { users: [...] } or { email, name, role }.',
      });
      return;
    }

    const results: Array<{ email: string; role: string; status: 'upserted' | 'rejected'; reason?: string }> = [];

    for (const item of rawList) {
      const entry = item as Partial<StaffInviteInput>;
      const email = typeof entry.email === 'string' ? entry.email.trim().toLowerCase() : '';
      const name = typeof entry.name === 'string' ? entry.name.trim() : '';
      const role = typeof entry.role === 'string' ? entry.role.trim().toUpperCase() : '';

      if (!email || !name || !ALLOWED_STAFF_ROLES.has(role)) {
        results.push({
          email: email || 'unknown',
          role: role || 'unknown',
          status: 'rejected',
          reason: 'Valid email, name, and staff role are required.',
        });
        continue;
      }

      const preferredPortal =
        role === 'CAPTAIN' || role === 'ACTING_CAPTAIN' || role === 'SQUAD_CAPTAIN'
          ? 'captain'
          : role === 'HUNTER' || role === 'LEAD_HUNTER'
            ? 'hunter'
            : 'employee';

      await prisma.user.upsert({
        where: { email },
        update: {
          name,
          role,
          roles: [role],
          preferredPortal,
          department: entry.department?.trim() || 'DAMAC Hills 2',
          ...(entry.phone ? { phone: entry.phone.trim() } : {}),
          status: 'active',
        },
        create: {
          email,
          name,
          role,
          roles: [role],
          preferredPortal,
          department: entry.department?.trim() || 'DAMAC Hills 2',
          ...(entry.phone ? { phone: entry.phone.trim() } : {}),
          status: 'active',
        },
      });

      results.push({ email, role, status: 'upserted' });
    }

    const upsertedCount = results.filter(r => r.status === 'upserted').length;
    res.status(200).json({
      success: true,
      data: {
        total: results.length,
        upsertedCount,
        rejectedCount: results.length - upsertedCount,
        results,
      },
    });
  }
);
