import { Router, Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';

const router = Router();
const prisma = new PrismaClient();

export interface ViewingDto {
  id: string;
  leadName: string;
  propertyName: string;
  scheduledAt: string;
  status: string;
  dubaiAreaId: string | null;
}

/**
 * GET /api/viewings
 * Lists viewings with optional ?status= and ?dubaiAreaId= filters.
 */
router.get('/', async (req: Request, res: Response) => {
  try {
    const status = typeof req.query.status === 'string' ? req.query.status.trim() : undefined;
    const dubaiAreaId =
      typeof req.query.dubaiAreaId === 'string' ? req.query.dubaiAreaId.trim() : undefined;

    const where: Record<string, unknown> = {};
    if (status && status.toLowerCase() !== 'all') {
      where.status = { equals: status, mode: 'insensitive' };
    }
    if (dubaiAreaId && dubaiAreaId.toLowerCase() !== 'all') {
      where.property = { dubaiAreaId };
    }

    const rows = await prisma.viewing.findMany({
      where,
      orderBy: { scheduledAt: 'asc' },
      take: 100,
      include: {
        property: { select: { title: true, location: true, dubaiAreaId: true } },
        lead: { select: { name: true } },
        user: { select: { name: true } },
      },
    });

    const viewings: ViewingDto[] = rows.map((row) => ({
      id: row.id,
      leadName: row.lead?.name || row.user?.name || 'Client',
      propertyName: row.property?.title || row.property?.location || 'Dubai Property',
      scheduledAt: row.scheduledAt instanceof Date ? row.scheduledAt.toISOString() : String(row.scheduledAt ?? ''),
      status: row.status,
      dubaiAreaId: row.property?.dubaiAreaId ?? null,
    }));

    return res.json({ ok: true, viewings });
  } catch (error) {
    console.error('[GET /api/viewings] Error:', error);
    return res.status(500).json({ ok: false, error: 'Failed to fetch viewings' });
  }
});

/**
 * PATCH /api/viewings/:id
 * Updates viewing status (e.g. confirmed) or scheduledAt timestamp.
 */
router.patch('/:id', async (req: Request, res: Response) => {
  try {
    const rawId = req.params.id;
    const id = Array.isArray(rawId) ? rawId[0] : rawId;
    const { status, scheduledAt } = req.body as { status?: string; scheduledAt?: string };

    const data: Record<string, unknown> = {};
    if (typeof status === 'string' && status.trim()) {
      data.status = status.trim();
      if (status.trim().toLowerCase() === 'confirmed') {
        data.confirmedAt = new Date();
      }
    }
    if (typeof scheduledAt === 'string' && scheduledAt.trim()) {
      const parsed = new Date(scheduledAt);
      if (Number.isNaN(parsed.getTime())) {
        return res.status(400).json({ ok: false, error: 'Invalid scheduledAt date' });
      }
      data.scheduledAt = parsed;
    }

    const updated = await prisma.viewing.update({
      where: { id },
      data,
      include: {
        property: { select: { title: true, location: true, dubaiAreaId: true } },
        lead: { select: { name: true } },
        user: { select: { name: true } },
      },
    });

    const row = updated as typeof updated & {
      property?: { title?: string | null; location?: string | null; dubaiAreaId?: string | null } | null;
      lead?: { name?: string | null } | null;
      user?: { name?: string | null } | null;
    };

    const viewing: ViewingDto = {
      id: row.id,
      leadName: row.lead?.name || row.user?.name || 'Client',
      propertyName: row.property?.title || row.property?.location || 'Dubai Property',
      scheduledAt: row.scheduledAt instanceof Date ? row.scheduledAt.toISOString() : String(row.scheduledAt ?? ''),
      status: row.status,
      dubaiAreaId: row.property?.dubaiAreaId ?? null,
    };

    return res.json({ ok: true, viewing });
  } catch (error) {
    console.error('[PATCH /api/viewings/:id] Error:', error);
    return res.status(500).json({ ok: false, error: 'Failed to update viewing' });
  }
});

export default router;
