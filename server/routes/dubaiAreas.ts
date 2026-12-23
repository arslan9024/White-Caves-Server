import { Router, Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';

const router = Router();
const prisma = new PrismaClient();

export interface CountryDto {
  id: string;
  slug: string;
  name: string;
  isoCode: string;
  dialCode: string | null;
  sortOrder: number;
}

export interface EmirateDto {
  id: string;
  slug: string;
  name: string;
  code: string;
  countryId: string | null;
  sortOrder: number;
}

export interface DubaiAreaDto {
  id: string;
  slug: string;
  name: string;
  developer: string | null;
  category: string | null;
  emirateId: string | null;
  isPriority: boolean;
  sortOrder: number;
}

/**
 * GET /api/dubai-areas/countries
 * Returns active countries ordered by sortOrder ascending, then name ascending.
 */
router.get('/countries', async (_req: Request, res: Response) => {
  try {
    const countries = await prisma.country.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      select: {
        id: true,
        slug: true,
        name: true,
        isoCode: true,
        dialCode: true,
        sortOrder: true,
      },
    });

    res.setHeader('X-Data-Classification', 'PUBLIC');
    res.json({ ok: true, status: 'OK', data: countries });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to load countries';
    res.status(500).json({ ok: false, status: 'ERROR', error: message });
  }
});

/**
 * GET /api/dubai-areas/emirates
 * Returns active Emirates ordered by sortOrder ascending.
 * Supports optional ?countryId= or ?countrySlug=
 */
router.get('/emirates', async (req: Request, res: Response) => {
  try {
    const countryId = typeof req.query.countryId === 'string' ? req.query.countryId.trim() : '';
    const countrySlug = typeof req.query.countrySlug === 'string' ? req.query.countrySlug.trim() : '';

    const where: Record<string, unknown> = { isActive: true };
    if (countryId) {
      where.countryId = countryId;
    } else if (countrySlug) {
      where.country = { slug: countrySlug };
    }

    const emirates = await prisma.emirate.findMany({
      where,
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      select: {
        id: true,
        slug: true,
        name: true,
        code: true,
        countryId: true,
        sortOrder: true,
      },
    });

    res.setHeader('X-Data-Classification', 'PUBLIC');
    res.json({ ok: true, status: 'OK', data: emirates });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to load Emirates';
    res.status(500).json({ ok: false, status: 'ERROR', error: message });
  }
});

/**
 * GET /api/dubai-areas
 * Returns active areas ordered by sortOrder ascending, then name ascending.
 * Supports optional query params: ?search=, ?developer=, ?priorityOnly=true, ?emirateId=, ?emirateSlug=
 */
router.get('/', async (req: Request, res: Response) => {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const developer = typeof req.query.developer === 'string' ? req.query.developer.trim() : '';
    const emirateId = typeof req.query.emirateId === 'string' ? req.query.emirateId.trim() : '';
    const emirateSlug = typeof req.query.emirateSlug === 'string' ? req.query.emirateSlug.trim() : '';
    const priorityOnly = req.query.priorityOnly === 'true';

    const where: Record<string, unknown> = { isActive: true };
    if (priorityOnly) {
      where.isPriority = true;
    }
    if (developer) {
      where.developer = developer;
    }
    if (emirateId) {
      where.emirateId = emirateId;
    } else if (emirateSlug) {
      where.emirate = { slug: emirateSlug };
    }
    if (search) {
      where.name = { contains: search, mode: 'insensitive' };
    }

    const areas = await prisma.dubaiArea.findMany({
      where,
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      select: {
        id: true,
        slug: true,
        name: true,
        developer: true,
        category: true,
        emirateId: true,
        isPriority: true,
        sortOrder: true,
      },
    });

    res.setHeader('X-Data-Classification', 'PUBLIC');
    res.json({ ok: true, status: 'OK', data: areas });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to load Dubai areas';
    res.status(500).json({ ok: false, status: 'ERROR', error: message });
  }
});

export default router;
