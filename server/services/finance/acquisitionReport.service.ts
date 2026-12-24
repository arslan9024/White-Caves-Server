import { AcquisitionChannel, PrismaClient } from '@prisma/client';
import {
  DEFAULT_AGENT_SPLIT_RATIO,
} from './acquisitionMetrics.constants';
import {
  AcquisitionMetricsResult,
  computeAcquisitionMetrics,
} from './acquisitionMetrics.fp';

export interface AcquisitionReportQuery {
  readonly campaignId?: string;
  readonly channel?: AcquisitionChannel;
  readonly from?: Date;
  readonly to?: Date;
  readonly defaultAgentSplitRatio?: number;
}

export interface ChannelBreakdownItem {
  readonly channel: AcquisitionChannel;
  readonly metrics: AcquisitionMetricsResult;
}

export interface AcquisitionReportResponse {
  readonly filters: {
    readonly campaignId: string | null;
    readonly channel: AcquisitionChannel | null;
    readonly from: string | null;
    readonly to: string | null;
  };
  readonly overall: AcquisitionMetricsResult;
  readonly byChannel: readonly ChannelBreakdownItem[];
}

export class AcquisitionReportService {
  constructor(private readonly prisma: PrismaClient) {}

  async generateReport(query: AcquisitionReportQuery): Promise<AcquisitionReportResponse> {
    const splitRatio = query.defaultAgentSplitRatio ?? DEFAULT_AGENT_SPLIT_RATIO;
    const dateFilter =
      query.from || query.to
        ? {
            ...(query.from ? { gte: query.from } : {}),
            ...(query.to ? { lte: query.to } : {}),
          }
        : undefined;

    const [spends, deals] = await Promise.all([
      this.prisma.campaignSpend.findMany({
        where: {
          ...(query.campaignId ? { campaignId: query.campaignId } : {}),
          ...(query.channel ? { channel: query.channel } : {}),
          ...(dateFilter ? { periodStart: dateFilter } : {}),
        },
        select: { channel: true, amountAed: true },
      }),
      this.prisma.dealPipeline.findMany({
        where: {
          stage: 'COMPLETED',
          ...(query.campaignId ? { campaignId: query.campaignId } : {}),
          ...(query.channel ? { acquisitionChannel: query.channel } : {}),
          ...(dateFilter ? { updatedAt: dateFilter } : {}),
        },
        select: {
          acquisitionChannel: true,
          commissionAED: true,
          vatAED: true,
          rewardTierSplit: true,
        },
      }),
    ]);

    const totalSpendAed = spends.reduce((acc, s) => acc + (s.amountAed ?? 0), 0);
    const totalExVatCommission = deals.reduce((acc, d) => {
      const commission = d.commissionAED ?? 0;
      const vat = d.vatAED ?? 0;
      return acc + Math.max(0, commission - vat);
    }, 0);

    const avgSplit =
      deals.length > 0
        ? deals.reduce((acc, d) => acc + (d.rewardTierSplit ?? splitRatio), 0) / deals.length
        : splitRatio;

    const overall = computeAcquisitionMetrics({
      totalSpendAed,
      grossCommissionAed: totalExVatCommission,
      includesVat: false,
      agentSplitRatio: avgSplit,
      closedDealsCount: deals.length,
    });

    const channels = Object.values(AcquisitionChannel);
    const byChannel: ChannelBreakdownItem[] = channels
      .map((channel) => {
        const chSpend = spends
          .filter((s) => s.channel === channel)
          .reduce((acc, s) => acc + (s.amountAed ?? 0), 0);
        const chDeals = deals.filter((d) => d.acquisitionChannel === channel);
        const chComm = chDeals.reduce((acc, d) => {
          const commission = d.commissionAED ?? 0;
          const vat = d.vatAED ?? 0;
          return acc + Math.max(0, commission - vat);
        }, 0);
        const chSplit =
          chDeals.length > 0
            ? chDeals.reduce((acc, d) => acc + (d.rewardTierSplit ?? splitRatio), 0) / chDeals.length
            : splitRatio;

        return {
          channel,
          metrics: computeAcquisitionMetrics({
            totalSpendAed: chSpend,
            grossCommissionAed: chComm,
            includesVat: false,
            agentSplitRatio: chSplit,
            closedDealsCount: chDeals.length,
          }),
        };
      })
      .filter((item) => item.metrics.spendAed > 0 || item.metrics.closedDeals > 0);

    return {
      filters: {
        campaignId: query.campaignId ?? null,
        channel: query.channel ?? null,
        from: query.from ? query.from.toISOString() : null,
        to: query.to ? query.to.toISOString() : null,
      },
      overall,
      byChannel,
    };
  }
}
