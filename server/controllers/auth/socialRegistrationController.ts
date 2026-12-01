import { Response } from 'express';
import jwt from 'jsonwebtoken';
import { asyncHandler, AppError } from '../../middleware/errorHandler.js';
import { JWT_SECRET } from '../../config/env.js';
import { prisma } from '../../database.js';
import { RouteRequest, db, SUPERUSER_EMAIL, JWT_SIGN_OPTIONS } from './authCommon.js';
import { isRoleConfirmed, resolveSelfServiceRole } from './selfServiceRolePolicy.js';

export const completeSocialRegistrationHandler = asyncHandler(
  async (req: RouteRequest, res: Response) => {
    const userId = req.user?.id;
    if (!userId) throw new AppError('Not authenticated', 401);

    const currentUser = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, role: true },
    });

    if (!currentUser) {
      throw new AppError('User not found', 404);
    }

    const isSuperuser = currentUser.email.toLowerCase().trim() === SUPERUSER_EMAIL;

    // Law T20: a persona can only be self-assigned ONCE. Any later change must go
    // through the admin-approved RoleRequest flow (POST /api/users/role-request).
    if (!isSuperuser && isRoleConfirmed(currentUser.role)) {
      throw new AppError(
        'Your role is already confirmed. Submit a role request to change it.',
        409
      );
    }

    const { role, category } = req.body;
    if (!isSuperuser && (!category || !role)) {
      throw new AppError('category and role are required', 400);
    }

    const decision = resolveSelfServiceRole({ isSuperuser, category, role });

    const user = await prisma.user.update({
      where: { id: userId },
      data: { role: decision.role, status: decision.status },
    });

    if (decision.pendingRoleRequest) {
      const existingRequest = await db.roleRequest.findFirst({
        where: { userId: user.id, requestedRole: decision.pendingRoleRequest, status: 'pending' },
      });
      if (!existingRequest) {
        await db.roleRequest.create({
          data: {
            userId: user.id,
            currentRole: decision.role,
            requestedRole: decision.pendingRoleRequest,
            reason: 'Self-registered as staff (Licensed Broker) via social sign-in',
            status: 'pending',
          },
        });
      }
    }

    // Issue a new JWT reflecting the updated role
    const token = jwt.sign(
      { id: user.id, email: user.email, role: user.role },
      JWT_SECRET,
      JWT_SIGN_OPTIONS
    );

    await prisma.activity.create({
      data: {
        type: 'system',
        action: 'created',
        description: `Social user completed registration: ${user.name || user.email} (${decision.category}/${decision.role}${decision.pendingRoleRequest ? `, requested ${decision.pendingRoleRequest}` : ''})`,
        userId: user.id,
      },
    });

    res.status(200).json({
      success: true,
      data: {
        token,
        pendingApproval: Boolean(decision.pendingRoleRequest),
        requestedRole: decision.pendingRoleRequest,
        user: {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
          status: user.status,
          department: user.department,
          isRoleConfirmed: isRoleConfirmed(user.role),
        },
      },
    });
  }
);

