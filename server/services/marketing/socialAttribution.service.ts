/**
 * ============================================================================
 * SOCIAL ATTRIBUTION SERVICE — OOP (AEG-046 & WHATSAPP LINDA UTM)
 * ============================================================================
 * Links inbound WhatsApp Linda & POST /api/leads utm_campaign leads to
 * SocialPost records and rolls up leadsGenerated, viewingsBooked, and
 * grossCommissionAed into SocialCampaignMetric.
 * ============================================================================
 */

import { prisma } from '../../db.js';
import type { SocialRoasMetrics } from '../../../../shared/contracts/socialMarketing.contracts.js';
import { aggregateSocialRoas, calculateSocialRoas } from './socialRoasMath.fp.js';

export interface AttributionResult {
  readonly ok: boolean;
  readonly linkedPostId: string | null;
  readonly utmCampaign: string | null;
  readonly status: 'LINKED' | 'NOT_FOUND' | 'NO_UTM';
}

export class SocialAttributionService {
  public async attributeLeadByUtm(
    leadId: string,
    utmCampaign?: string | null,
  ): Promise<AttributionResult> {
    const cleanUtm = utmCampaign?.trim();
    if (!cleanUtm) {
      return {
        ok: true,
        linkedPostId: null,
        utmCampaign: null,
        status: 'NO_UTM',
      };
    }

    const post = await prisma.socialPost.findUnique({
      where: { utmCampaign: cleanUtm },
      select: { id: true, utmCampaign: true },
    });

    if (!post) {
      return {
        ok: true,
        linkedPostId: null,
        utmCampaign: cleanUtm,
        status: 'NOT_FOUND',
      };
    }

    await prisma.lead.update({
      where: { id: leadId },
      data: {
        sourceSocialPostId: post.id,
        utmCampaign: cleanUtm,
      },
    });

    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);

    const existingMetric = await prisma.socialCampaignMetric.findFirst({
      where: {
        socialPostId: post.id,
        metricDate: today,
      },
    });

    if (existingMetric) {
      await prisma.socialCampaignMetric.update({
        where: { id: existingMetric.id },
        data: {
          leadsGenerated: { increment: 1 },
        },
      });
    } else {
      await prisma.socialCampaignMetric.create({
        data: {
          socialPostId: post.id,
          metricDate: today,
          leadsGenerated: 1,
        },
      });
    }

    return {
      ok: true,
      linkedPostId: post.id,
      utmCampaign: cleanUtm,
      status: 'LINKED',
    };
  }

  public async recordDealCommission(
    utmCampaign: string,
    grossCommissionAed: number,
  ): Promise<boolean> {
    const post = await prisma.socialPost.findUnique({
      where: { utmCampaign },
      select: { id: true },
    });
    if (!post) {
      return false;
    }

    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);

    const existingMetric = await prisma.socialCampaignMetric.findFirst({
      where: {
        socialPostId: post.id,
        metricDate: today,
      },
    });

    if (existingMetric) {
      await prisma.socialCampaignMetric.update({
        where: { id: existingMetric.id },
        data: {
          closedDealsCount: { increment: 1 },
          grossCommissionAed: { increment: Math.max(0, grossCommissionAed) },
        },
      });
    } else {
      await prisma.socialCampaignMetric.create({
        data: {
          socialPostId: post.id,
          metricDate: today,
          closedDealsCount: 1,
          grossCommissionAed: Math.max(0, grossCommissionAed),
        },
      });
    }

    return true;
  }

  public async getAnalyticsSummary(): Promise<{
    readonly totals: SocialRoasMetrics;
    readonly byPost: ReadonlyArray<{
      readonly postId: string;
      readonly platform: string;
      readonly clusterName: string | null;
      readonly utmCampaign: string;
      readonly metrics: SocialRoasMetrics;
    }>;
  }> {
    const posts = await prisma.socialPost.findMany({
      include: {
        metrics: true,
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });

    const byPost = posts.map((post) => {
      const summed = post.metrics.reduce(
        (acc, m) => ({
          impressions: acc.impressions + m.impressions,
          clicks: acc.clicks + m.clicks,
          leadsGenerated: acc.leadsGenerated + m.leadsGenerated,
          viewingsBooked: acc.viewingsBooked + m.viewingsBooked,
          closedDealsCount: acc.closedDealsCount + m.closedDealsCount,
          grossCommissionAed: acc.grossCommissionAed + m.grossCommissionAed,
        }),
        {
          impressions: 0,
          clicks: 0,
          leadsGenerated: 0,
          viewingsBooked: 0,
          closedDealsCount: 0,
          grossCommissionAed: 0,
        },
      );

      const metrics = calculateSocialRoas({
        adSpendAed: post.adSpendAed,
        ...summed,
      });

      return {
        postId: post.id,
        platform: post.platform,
        clusterName: post.clusterName ?? null,
        utmCampaign: post.utmCampaign,
        metrics,
      };
    });

    const totals = aggregateSocialRoas(
      byPost.map((item) => ({
        adSpendAed: item.metrics.adSpendAed,
        impressions: item.metrics.impressions,
        clicks: item.metrics.clicks,
        leadsGenerated: item.metrics.leadsGenerated,
        viewingsBooked: item.metrics.viewingsBooked,
        closedDealsCount: item.metrics.closedDealsCount,
        grossCommissionAed: item.metrics.grossCommissionAed,
      })),
    );

    return { totals, byPost };
  }
}

export const socialAttributionService = new SocialAttributionService();
