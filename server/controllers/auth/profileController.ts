// FILE: server/controllers/auth/profileController.ts
/**
 * User Profile Controllers
 * Single Purpose: Fetch and update the authenticated user's profile.
 */

import { Response } from 'express';
import { asyncHandler, AppError } from '../../middleware/errorHandler.js';
import type { AuthRequest } from '../../middleware/auth.js';
import { prisma } from '../../database.js';
import { sanitizeString } from '../../utils/sanitize.js';
import { RouteRequest } from './authCommon.js';
import { profileQueryService } from '../../services/auth/profileQuery.service.js';

export const getProfileHandler = asyncHandler(async (req: RouteRequest, res: Response) => {
  const userId = req.user?.id;
  if (!userId) throw new AppError('Not authenticated', 401);

  const data = await profileQueryService.getProfileByUserIdOrEmail(userId, req.user?.email);

  res.status(200).json({
    success: true,
    data,
  });
});

export const patchProfileHandler = asyncHandler(async (req: RouteRequest, res: Response) => {
  const userId = req.user?.id;
  if (!userId) throw new AppError('Not authenticated', 401);

  const { name, phone, photoUrl } = req.body;
  const data: Record<string, unknown> = {};
  if (name !== undefined) {
    const sanitized = sanitizeString(name.trim());
    if (sanitized.length > 100) throw new AppError('Name must be 100 characters or less', 400);
    data.name = sanitized;
  }
  if (phone !== undefined) {
    const sanitized = sanitizeString((phone || '').trim());
    if (sanitized.length > 30) throw new AppError('Phone must be 30 characters or less', 400);
    data.phone = sanitized || null;
  }
  if (photoUrl !== undefined) {
    const url = (photoUrl || '').trim();
    if (url && !/^https?:\/\//i.test(url))
      throw new AppError('Photo URL must be a valid HTTP/HTTPS URL', 400);
    if (url.length > 500) throw new AppError('Photo URL must be 500 characters or less', 400);
    data.photoUrl = url || null;
  }

  const user = await prisma.user.update({
    where: { id: userId },
    data,
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      phone: true,
      department: true,
      photoUrl: true,
    },
  });

  res.status(200).json({ success: true, data: user });
});
