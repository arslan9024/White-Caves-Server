/**
 * ============================================================================
 * SOCIAL ATTRIBUTION SERVICE — WHATSAPP LINDA UTM ROLLUP (AEGIS V6.1)
 * ============================================================================
 * Matches inbound WhatsApp Linda / Web leads carrying `utm_campaign` to
 * `SocialPost` and increments `SocialCampaignMetric` counters.
 * ============================================================================
 */

export interface SocialAttributionStore {
  findPostByUtmCampaign(
    utmCampaign: string,
  ): Promise<{ id: string; utmCampaign: string } | null>;
  incrementLeadMetric(
    socialPostId: string,
    dealRevenueAed?: number,
  ): Promise<{ leadsGenerated: number; closedDealsRevenue: number }>;
}

export interface AttributeLeadResult {
  readonly ok: boolean;
  readonly matched: boolean;
  readonly socialPostId?: string;
  readonly utmCampaign?: string;
  readonly leadsGenerated?: number;
  readonly closedDealsRevenue?: number;
}

export class SocialAttributionService {
  constructor(private readonly store: SocialAttributionStore) {}

  public async attributeInboundLead(
    utmCampaign?: string | null,
    dealRevenueAed = 0,
  ): Promise<AttributeLeadResult> {
    const normalized = utmCampaign?.trim();
    if (!normalized) {
      return { ok: true, matched: false };
    }

    const post = await this.store.findPostByUtmCampaign(normalized);
    if (!post) {
      return { ok: true, matched: false, utmCampaign: normalized };
    }

    const updated = await this.store.incrementLeadMetric(
      post.id,
      dealRevenueAed,
    );

    return {
      ok: true,
      matched: true,
      socialPostId: post.id,
      utmCampaign: post.utmCampaign,
      leadsGenerated: updated.leadsGenerated,
      closedDealsRevenue: updated.closedDealsRevenue,
    };
  }
}

