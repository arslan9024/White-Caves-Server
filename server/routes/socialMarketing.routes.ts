/**
 * ============================================================================
 * FLOOR 02 SOCIAL MARKETING ROUTES (`/api/marketing/social/*`)
 * ============================================================================
 * Enforces INTERNAL classification + X-Data-Classification header (AEG-051).
 * ============================================================================
 */

import { Router, type Request, type Response, type NextFunction } from 'express';
import { prisma } from '../db.js';
import {
  generateBatchVideoScripts,
  generateShortVideoScript,
} from '../services/marketing/shortVideoScript.fp.js';
import { evaluateSocialPostGuard } from '../services/marketing/socialPostGuard.fp.js';
import { socialPublisherService } from '../services/marketing/socialPublisher.service.js';
import { socialAttributionService } from '../services/marketing/socialAttribution.service.js';

export const socialMarketingRouter = Router();

function enforceInternalClassification(
  _req: Request,
  res: Response,
  next: NextFunction,
): void {
  res.setHeader('X-Data-Classification', 'INTERNAL');
  next();
}

socialMarketingRouter.use(enforceInternalClassification);

socialMarketingRouter.get('/accounts', async (_req: Request, res: Response) => {
  try {
    const accounts = await prisma.socialAccount.findMany({
      orderBy: { createdAt: 'desc' },
    });
    res.json({ ok: true, data: accounts });
  } catch (error) {
    res.status(500).json({ ok: false, error: (error as Error).message });
  }
});

socialMarketingRouter.get('/posts', async (_req: Request, res: Response) => {
  try {
    const posts = await prisma.socialPost.findMany({
      include: { metrics: true },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    res.json({ ok: true, data: posts });
  } catch (error) {
    res.status(500).json({ ok: false, error: (error as Error).message });
  }
});

socialMarketingRouter.post(
  '/posts/generate-script',
  (req: Request, res: Response) => {
    const {
      platform = 'INSTAGRAM',
      durationSec = 30,
      clusterName = 'Victoria',
      propertyId = null,
      propertyType = 'Townhouse',
      bedrooms = 3,
      priceAed = 1650000,
      keyFeature,
      trakheesiPermitNo = null,
      formAStatus = null,
    } = req.body ?? {};

    const script = generateShortVideoScript({
      platform: platform === 'TIKTOK' ? 'TIKTOK' : 'INSTAGRAM',
      durationSec: durationSec === 15 || durationSec === 60 ? durationSec : 30,
      clusterName,
      propertyId,
      propertyType,
      bedrooms,
      priceAed,
      keyFeature,
    });

    const guard = evaluateSocialPostGuard({
      platform: script.platform,
      caption: `${script.hook} ${script.cta}`,
      videoScript: script,
      propertyId,
      trakheesiPermitNo,
      formAStatus,
      clusterName,
    });

    res.json({ ok: true, data: { script, guard } });
  },
);

socialMarketingRouter.post(
  '/posts/batch-scripts',
  (req: Request, res: Response) => {
    const { items = [], platform = 'INSTAGRAM', durationSec = 30 } = req.body ?? {};
    if (!Array.isArray(items) || items.length === 0) {
      res.status(400).json({ ok: false, error: 'items array is required' });
      return;
    }

    const results = generateBatchVideoScripts(
      items,
      platform === 'TIKTOK' ? 'TIKTOK' : 'INSTAGRAM',
      durationSec === 15 || durationSec === 60 ? durationSec : 30,
    );

    res.json({ ok: true, data: results });
  },
);

socialMarketingRouter.post(
  '/posts/:id/approve',
  async (req: Request, res: Response) => {
    try {
      const { id } = req.params;
      const existing = await prisma.socialPost.findUnique({ where: { id } });
      if (!existing) {
        res.status(404).json({ ok: false, error: 'SocialPost not found' });
        return;
      }

      const guard = evaluateSocialPostGuard({
        platform: existing.platform as 'INSTAGRAM' | 'TIKTOK' | 'FACEBOOK' | 'LINKEDIN' | 'X',
        caption: existing.caption,
        propertyId: existing.propertyId,
        trakheesiPermitNo: existing.trakheesiPermitNo,
        formAStatus: existing.propertyId ? 'SIGNED' : null,
        clusterName: existing.clusterName,
      });

      if (!guard.ok) {
        res.status(422).json({
          ok: false,
          error: 'Blocked by AEG-043-P / RERA Trakheesi policy',
          violations: guard.violations,
        });
        return;
      }

      const updated = await prisma.socialPost.update({
        where: { id },
        data: { status: 'SCHEDULED' },
      });

      res.json({ ok: true, data: updated });
    } catch (error) {
      res.status(500).json({ ok: false, error: (error as Error).message });
    }
  },
);

socialMarketingRouter.post(
  '/posts/:id/publish',
  async (req: Request, res: Response) => {
    try {
      const { id } = req.params;
      const dryRun = Boolean(req.body?.dryRun);
      const existing = await prisma.socialPost.findUnique({ where: { id } });
      if (!existing) {
        res.status(404).json({ ok: false, error: 'SocialPost not found' });
        return;
      }

      const result = await socialPublisherService.publish({
        postId: existing.id,
        platform: existing.platform as 'INSTAGRAM' | 'TIKTOK' | 'FACEBOOK' | 'LINKEDIN' | 'X',
        caption: existing.caption,
        propertyId: existing.propertyId,
        trakheesiPermitNo: existing.trakheesiPermitNo,
        formAStatus: existing.propertyId ? 'SIGNED' : null,
        clusterName: existing.clusterName,
        dryRun,
      });

      if (!result.ok) {
        res.status(422).json({ ok: false, data: result });
        return;
      }

      if (!dryRun) {
        await prisma.socialPost.update({
          where: { id },
          data: {
            status: 'PUBLISHED',
            publishedAt: new Date(),
          },
        });
      }

      res.json({ ok: true, data: result });
    } catch (error) {
      res.status(500).json({ ok: false, error: (error as Error).message });
    }
  },
);

socialMarketingRouter.get(
  '/analytics/summary',
  async (_req: Request, res: Response) => {
    try {
      const summary = await socialAttributionService.getAnalyticsSummary();
      res.json({ ok: true, data: summary });
    } catch (error) {
      res.status(500).json({ ok: false, error: (error as Error).message });
    }
  },
);
