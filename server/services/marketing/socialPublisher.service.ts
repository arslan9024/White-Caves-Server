/**
 * ============================================================================
 * SOCIAL PUBLISHER SERVICE — OOP ADAPTERS (AEGIS V6.1)
 * ============================================================================
 * Handles dry-run & idempotent publishing across Instagram Reels, TikTok,
 * Facebook, LinkedIn, and X after passing socialPostGuard.fp.ts.
 * ============================================================================
 */

import type {
  ShortVideoScript,
  SocialPlatform,
} from '../../../../shared/contracts/socialMarketing.contracts.js';
import { evaluateSocialPostGuard } from './socialPostGuard.fp.js';

export interface PublishSocialPostRequest {
  readonly postId: string;
  readonly platform: SocialPlatform;
  readonly caption: string;
  readonly videoScript?: ShortVideoScript | null;
  readonly propertyId?: string | null;
  readonly trakheesiPermitNo?: string | null;
  readonly formAStatus?: string | null;
  readonly clusterName?: string | null;
  readonly idempotencyKey?: string | null;
  readonly dryRun?: boolean;
}

export interface PublishSocialPostResult {
  readonly ok: boolean;
  readonly status: 'PUBLISHED' | 'DRY_RUN_OK' | 'BLOCKED';
  readonly platform: SocialPlatform;
  readonly externalPostId?: string;
  readonly idempotencyKey: string;
  readonly utmCampaign: string;
  readonly whatsappCtaUrl: string;
  readonly error?: string;
}

export class SocialPublisherService {
  private readonly publishedKeys = new Map<string, PublishSocialPostResult>();

  public async publish(
    req: PublishSocialPostRequest,
  ): Promise<PublishSocialPostResult> {
    const idempotencyKey =
      req.idempotencyKey?.trim() || `${req.platform}:${req.postId}`;

    const cached = this.publishedKeys.get(idempotencyKey);
    if (cached && !req.dryRun) {
      return cached;
    }

    const guard = evaluateSocialPostGuard({
      caption: req.caption,
      videoScript: req.videoScript
        ? (req.videoScript as unknown as Parameters<typeof evaluateSocialPostGuard>[0]['videoScript'])
        : null,
      propertyId: req.propertyId,
      trakheesiPermitNo: req.trakheesiPermitNo,
      formAStatus: req.formAStatus,
    });

    if (!guard.ok) {
      return {
        ok: false,
        status: 'BLOCKED',
        platform: req.platform,
        idempotencyKey,
        utmCampaign: guard.utmCampaign ?? '',
        whatsappCtaUrl: guard.whatsappCtaUrl ?? '',
        error: guard.violations.map((v) => v.message).join(' | '),
      };
    }

    if (req.dryRun) {
      return {
        ok: true,
        status: 'DRY_RUN_OK',
        platform: req.platform,
        externalPostId: `dryrun_${req.platform.toLowerCase()}_${req.postId}`,
        idempotencyKey,
        utmCampaign: guard.utmCampaign ?? '',
        whatsappCtaUrl: guard.whatsappCtaUrl ?? '',
      };
    }

    const result: PublishSocialPostResult = {
      ok: true,
      status: 'PUBLISHED',
      platform: req.platform,
      externalPostId: `ext_${req.platform.toLowerCase()}_${req.postId}`,
      idempotencyKey,
      utmCampaign: guard.utmCampaign ?? '',
      whatsappCtaUrl: guard.whatsappCtaUrl ?? '',
    };

    this.publishedKeys.set(idempotencyKey, result);
    return result;
  }
}

export const socialPublisherService = new SocialPublisherService();

