/**
 * ============================================================================
 * FLOOR 02 SOCIAL MARKETING ROUTES (`/api/marketing/social/*`)
 * ============================================================================
 * Enforces `INTERNAL` classification + `X-Data-Classification` header (AEG-051).
 * ============================================================================
 */

import { Router, type Request, type Response, type NextFunction } from 'express';
import { evaluateSocialPostGuard } from '../services/marketing/socialPostGuard.fp.js';
import { generateShortVideoScript } from '../services/marketing/shortVideoScript.fp.js';
import { socialPublisherService } from '../services/marketing/socialPublisher.service.js';
import type {
  SocialAccountDTO,
  SocialPostDTO,
  SocialCampaignMetricDTO,
} from '../../shared/contracts/socialMarketing.contracts.js';

export const socialMarketingRouter = Router();

const DATA_CLASSIFICATION = 'INTERNAL';

function enforceInternalClassification(
  _req: Request,
  res: Response,
  next: NextFunction,
): void {
  res.setHeader('X-Data-Classification', DATA_CLASSIFICATION);
  next();
}

socialMarketingRouter.use(enforceInternalClassification);

const inMemoryAccounts: SocialAccountDTO[] = [
  {
    id: 'acc_ig_dh2',
    platform: 'INSTAGRAM',
    handle: '@dubai_dh2_living',
    displayName: 'DAMAC Hills 2 Living',
    status: 'ACTIVE',
  },
  {
    id: 'acc_tt_dh2',
    platform: 'TIKTOK',
    handle: '@dh2_tours',
    displayName: 'DH2 Property Tours',
    status: 'ACTIVE',
  },
];

const inMemoryPosts: SocialPostDTO[] = [];
const inMemoryMetrics: SocialCampaignMetricDTO[] = [];

socialMarketingRouter.get('/accounts', (_req: Request, res: Response) => {
  res.json({ ok: true, classification: DATA_CLASSIFICATION, data: inMemoryAccounts });
});

socialMarketingRouter.get('/posts', (_req: Request, res: Response) => {
  res.json({ ok: true, classification: DATA_CLASSIFICATION, data: inMemoryPosts });
});

socialMarketingRouter.post('/posts', (req: Request, res: Response) => {
  const {
    platform,
    format,
    caption,
    videoScriptJson,
    propertyId,
    trakheesiPermitNo,
    formAStatus,
    clusterName,
  } = req.body ?? {};

  const guard = evaluateSocialPostGuard({
    platform: platform ?? 'INSTAGRAM',
    caption: String(caption ?? ''),
    videoScript: videoScriptJson ?? null,
    propertyId: propertyId ?? null,
    trakheesiPermitNo: trakheesiPermitNo ?? null,
    formAStatus: formAStatus ?? null,
    clusterName: clusterName ?? null,
  });

  if (!guard.ok) {
    res.status(422).json({
      ok: false,
      classification: DATA_CLASSIFICATION,
      violations: guard.violations,
    });
    return;
  }

  const now = new Date().toISOString();
  const post: SocialPostDTO = {
    id: `post_${Date.now()}`,
    platform: platform ?? 'INSTAGRAM',
    format: format ?? 'STATIC',
    status: 'PENDING_APPROVAL',
    caption: guard.sanitizedCaption,
    videoScriptJson: videoScriptJson ?? null,
    propertyId: propertyId ?? undefined,
    trakheesiPermitNo: trakheesiPermitNo ?? undefined,
    formAStatus: formAStatus ?? undefined,
    utmCampaign: guard.utmCampaign,
    createdAt: now,
    updatedAt: now,
  };

  inMemoryPosts.push(post);
  res.status(201).json({ ok: true, classification: DATA_CLASSIFICATION, data: post });
});

socialMarketingRouter.post('/posts/generate-script', (req: Request, res: Response) => {
  const {
    durationSec = 30,
    platform = 'REEL',
    clusterName = 'Victoria',
    bedrooms = 3,
    propertyType = 'Townhouse',
    priceLabel = 'AED 1.65M',
    lifestyleHighlight,
    propertyId,
  } = req.body ?? {};

  const script = generateShortVideoScript({
    durationSec,
    platform,
    clusterName,
    bedrooms,
    propertyType,
    priceLabel,
    lifestyleHighlight,
    propertyId,
  });

  res.json({ ok: true, classification: DATA_CLASSIFICATION, data: script });
});

socialMarketingRouter.post('/posts/:id/approve', (req: Request, res: Response) => {
  const post = inMemoryPosts.find((p) => p.id === req.params.id);
  if (!post) {
    res.status(404).json({ ok: false, error: 'SocialPost not found' });
    return;
  }

  const updated: SocialPostDTO = {
    ...post,
    status: 'SCHEDULED',
    approvedBy: String(req.body?.approvedBy ?? 'Floor02_Director'),
    updatedAt: new Date().toISOString(),
  };
  const idx = inMemoryPosts.findIndex((p) => p.id === req.params.id);
  inMemoryPosts[idx] = updated;

  res.json({ ok: true, classification: DATA_CLASSIFICATION, data: updated });
});

socialMarketingRouter.post('/posts/:id/publish', async (req: Request, res: Response) => {
  const post = inMemoryPosts.find((p) => p.id === req.params.id);
  if (!post) {
    res.status(404).json({ ok: false, error: 'SocialPost not found' });
    return;
  }

  const result = await socialPublisherService.publish({
    postId: post.id,
    platform: post.platform,
    caption: post.caption,
    videoScript: post.videoScriptJson,
    propertyId: post.propertyId,
    trakheesiPermitNo: post.trakheesiPermitNo,
    formAStatus: post.formAStatus,
    dryRun: Boolean(req.body?.dryRun),
  });

  if (!result.ok) {
    res.status(422).json({ ok: false, classification: DATA_CLASSIFICATION, error: result.error });
    return;
  }

  if (!req.body?.dryRun) {
    const idx = inMemoryPosts.findIndex((p) => p.id === req.params.id);
    inMemoryPosts[idx] = {
      ...post,
      status: 'PUBLISHED',
      publishedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  }

  res.json({ ok: true, classification: DATA_CLASSIFICATION, data: result });
});

socialMarketingRouter.get('/analytics/summary', (_req: Request, res: Response) => {
  const totals = inMemoryMetrics.reduce(
    (acc, m) => ({
      impressions: acc.impressions + m.impressions,
      clicks: acc.clicks + m.clicks,
      leadsGenerated: acc.leadsGenerated + m.leadsGenerated,
      closedDealsRevenue: acc.closedDealsRevenue + m.closedDealsRevenue,
    }),
    { impressions: 0, clicks: 0, leadsGenerated: 0, closedDealsRevenue: 0 },
  );

  res.json({
    ok: true,
    classification: DATA_CLASSIFICATION,
    data: { totals, perPost: inMemoryMetrics },
  });
});

