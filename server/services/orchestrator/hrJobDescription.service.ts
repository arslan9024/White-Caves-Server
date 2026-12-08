import type { PrismaClient } from '@prisma/client';

export interface HrJobDescriptionItem {
  code: string;
  title: string;
  hrJobDescriptionBullet: string;
  executionMode: string;
  estimatedMinutes: number;
}

/**
 * Single Source of Truth: Generates human HR job descriptions directly from RupTaskTemplate.
 */
export async function getHrJobDescriptionsByAmgr(
  prisma: PrismaClient,
  amgrCode: string,
): Promise<{ amgrCode: string; bullets: HrJobDescriptionItem[] }> {
  const templates = await (prisma as unknown as Record<string, any>).rupTaskTemplate.findMany({
    where: { amgrCode },
    orderBy: { orderIndex: 'asc' },
    select: {
      code: true,
      title: true,
      hrJobDescriptionBullet: true,
      executionMode: true,
      estimatedMinutes: true,
    },
  });

  return { amgrCode, bullets: templates };
}
