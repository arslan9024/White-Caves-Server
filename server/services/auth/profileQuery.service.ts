// FILE: server/services/auth/profileQuery.service.ts
/**
 * Profile Query Service (OOP)
 * Single Purpose: Fetch user profile scalar fields and parallel relation counts
 * without triggering Prisma MongoDB `_count` `$lookup` 16MB BSON overflow (Error 4568).
 */

import { prisma } from '../../database.js';
import { AppError } from '../../middleware/errorHandler.js';
import { buildProfileResponsePayload, type ProfileCounts } from './profileMapper.fp.js';

export class ProfileQueryService {
  async getProfileByUserIdOrEmail(userId: string, email?: string) {
    const isValidObjectId = /^[a-fA-F0-9]{24}$/.test(userId);
    const whereClause = isValidObjectId
      ? { id: userId }
      : email
        ? { email }
        : null;

    if (!whereClause) {
      throw new AppError('User not found', 404);
    }

    const user = await prisma.user.findUnique({
      where: whereClause,
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        phone: true,
        department: true,
        photoUrl: true,
        status: true,
        createdAt: true,
        passwordHash: true,
      },
    });

    if (!user) {
      throw new AppError('User not found', 404);
    }

    const [leadsAssigned, commissions, properties] = await Promise.all([
      prisma.lead?.count ? prisma.lead.count({ where: { assignedToId: user.id } }) : Promise.resolve(0),
      prisma.commission?.count ? prisma.commission.count({ where: { agentId: user.id } }) : Promise.resolve(0),
      prisma.property?.count ? prisma.property.count({ where: { agentId: user.id } }) : Promise.resolve(0),
    ]);

    const counts: ProfileCounts = { leadsAssigned, commissions, properties };
    return buildProfileResponsePayload(user, counts);
  }
}

export const profileQueryService = new ProfileQueryService();
