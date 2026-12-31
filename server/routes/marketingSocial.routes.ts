/**
 * ============================================================================
 * FLOOR 02 SOCIAL MARKETING, VIDEO & ATTRIBUTION ROUTES (AEGIS V6.1)
 * ============================================================================
 * Exposes /api/marketing/social/* with INTERNAL classification +
 * X-Data-Classification header enforcement (AEG-051).
 */

import { Router, type Request, type Response, type NextFunction } from 'express';
import { prisma } from '../database.js';
import {
  buildDeterministicUtmCampaign,
  validateSocialPostGuard,
} from '../services/marketing/socialPostGuard.fp.js';
import { generateShortVideoScript } from '../services/marketing/shortVideoScript.fp.js';
import { socialPublisherService } from '../services/marketing/socialPublisher.service.js';
import type {
  GenerateVideoScriptRequest,
  SocialPlatform,
  SocialPostFormat,
} from '../../shared/contracts/socialMarketing.contracts.js';

const router = Router();

function enforceInternalClassification(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader('X-Data-Classification', 'INTERNAL');
  next();
}

router.use(enforceInternalClassification);

router.get('/accounts', async (_req: Request, res: Response) => {
  const accounts = await prisma.socialAccount.findMany({ orderBy: { platform: 'asc' } });
  res.json({ ok: true, classification: 'INTERNAL', data: accounts });
});

router.get('/posts', async (_req: Request, res: Response) => {
  const posts = await prisma.socialPost.findMany({
    include: { metrics: true },
    orderBy: { createdAt: 'desc' },
    take: 50,
  });
  res.json({ ok: true, classification: 'INTERNAL', data: posts });
});

router.post('/posts', async (req: Request, res: Response) => {
  const body = req.body as {
    platform: SocialPlatform;
    format: SocialPostFormat;
    caption: string;
    propertyId?: string;
    trakheesiPermitNo?: string;
    formAStatus?: string;
    cluster?: string;
    scheduledAt?: string;
  };

  const guard = validateSocialPostGuard({
    caption: body.caption ?? '',
    propertyId: body.propertyId,
    trakheesiPermitNo: body.trakheesiPermitNo,
    formAStatus: body.formAStatus,
    targetStatus: body.scheduledAt ? 'SCHEDULED' : 'PENDING_APPROVAL',
  });

  if (!guard.ok) {
    res.status(400).json({ ok: false, status: 'BLOCKED', violations: guard.violations });
    return;
  }

  const utmCampaign = buildDeterministicUtmCampaign({
    platform: body.platform,
    format: body.format,
    cluster: body.cluster,
    seed: Date.now().toString(36),
  });

  const post = await prisma.socialPost.create({
    data: {
      platform: body.platform,
      format: body.format,
      status: body.scheduledAt ? 'SCHEDULED' : 'PENDING_APPROVAL',
      caption: guard.sanitizedCaption ?? body.caption,
      propertyId: body.propertyId ?? null,
      trakheesiPermitNo: body.trakheesiPermitNo ?? null,
      formAStatus: body.formAStatus ?? null,
      utmCampaign,
      scheduledAt: body.scheduledAt ? new Date(body.scheduledAt) : null,
    },
  });

  res.status(201).json({ ok: true, data: post });
});

router.post('/posts/generate-script', (req: Request, res: Response) => {
  const payload = req.body as GenerateVideoScriptRequest;
  const script = generateShortVideoScript({
    ...payload,
    platform: (payload.platform === 'TIKTOK' ? 'TIKTOK_VIDEO' : 'REEL') as 'REEL' | 'TIKTOK_VIDEO',
    durationSec: (payload.durationSec ?? 30) as 15 | 30 | 60,
    bedrooms: payload.bedrooms ?? 3,
    propertyType: payload.propertyType ?? 'Townhouse',
    priceLabel: (payload as { priceLabel?: string }).priceLabel ?? 'AED 1.65M',
  });
  res.json({ ok: true, data: script });
});

router.post('/posts/:id/approve', async (req: Request, res: Response) => {
  const id = String(req.params.id);
  const { approvedBy } = req.body as { approvedBy?: string };
  const updated = await prisma.socialPost.update({
    where: { id },
    data: { status: 'SCHEDULED', approvedBy: approvedBy ?? 'MD-01' },
  });
  res.json({ ok: true, data: updated });
});

router.post('/posts/:id/publish', async (req: Request, res: Response) => {
  const id = String(req.params.id);
  const post = await prisma.socialPost.findUnique({ where: { id } });
  if (!post) {
    res.status(404).json({ ok: false, error: 'SocialPost not found' });
    return;
  }

  const guard = validateSocialPostGuard({
    caption: post.caption,
    propertyId: post.propertyId,
    trakheesiPermitNo: post.trakheesiPermitNo,
    formAStatus: post.formAStatus,
    targetStatus: 'PUBLISHED',
  });

  if (!guard.ok) {
    res.status(400).json({ ok: false, status: 'BLOCKED', violations: guard.violations });
    return;
  }

  const publishResult = await socialPublisherService.publish({
    postId: post.id,
    platform: post.platform as SocialPlatform,
    caption: post.caption,
    propertyId: post.propertyId,
    trakheesiPermitNo: post.trakheesiPermitNo,
    formAStatus: post.formAStatus,
    dryRun: true,
  });

  const updated = await prisma.socialPost.update({
    where: { id: post.id },
    data: {
      status: 'PUBLISHED',
      publishedAt: (publishResult as { publishedAt?: string }).publishedAt
        ? new Date((publishResult as { publishedAt?: string }).publishedAt!)
        : new Date(),
      idempotencyKey: publishResult.idempotencyKey,
    },
  });

  res.json({ ok: true, publishResult, data: updated });
});

router.get('/analytics/summary', async (_req: Request, res: Response) => {
  const posts = await prisma.socialPost.findMany({ include: { metrics: true } });
  const totalLeadsGenerated = posts.reduce(
    (sum, p) => sum + p.metrics.reduce((mSum, m) => mSum + m.leadsGenerated, 0),
    0
  );
  const totalClosedDealsRevenue = posts.reduce(
    (sum, p) => sum + p.metrics.reduce((mSum, m) => mSum + m.closedDealsRevenue, 0),
    0
  );
  res.json({
    ok: true,
    classification: 'INTERNAL',
    data: {
      totalPosts: posts.length,
      publishedPosts: posts.filter((p) => p.status === 'PUBLISHED').length,
      scheduledPosts: posts.filter((p) => p.status === 'SCHEDULED').length,
      pendingApprovalPosts: posts.filter((p) => p.status === 'PENDING_APPROVAL').length,
      totalLeadsGenerated,
      totalClosedDealsRevenue,
    },
  });
});

export default router;
