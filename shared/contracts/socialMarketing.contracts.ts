/**
 * ============================================================================
 * SOCIAL MARKETING & SHORT-FORM VIDEO CONTRACTS (FLOOR 02)
 * ============================================================================
 * Shared DTOs for AI Social Pulse, Batch Reels/TikTok Script Studio,
 * WhatsApp Linda UTM Attribution, and Broker Commission ROAS.
 * ============================================================================
 */

export type SocialPlatform =
  | 'INSTAGRAM'
  | 'TIKTOK'
  | 'FACEBOOK'
  | 'LINKEDIN'
  | 'X';

export type SocialPostFormat =
  | 'STATIC'
  | 'CAROUSEL'
  | 'REEL'
  | 'TIKTOK_VIDEO';

export type SocialPostStatus =
  | 'DRAFT'
  | 'PENDING_APPROVAL'
  | 'SCHEDULED'
  | 'PUBLISHED'
  | 'REJECTED';

export type VideoDurationSeconds = 15 | 30 | 60;

export interface VideoScriptSegment {
  readonly order: number;
  readonly startSec: number;
  readonly endSec: number;
  readonly visualCue: string;
  readonly voiceover: string;
  readonly onScreenText: string;
}

export interface ShortVideoScript {
  readonly platform: 'INSTAGRAM' | 'TIKTOK';
  readonly durationSec: VideoDurationSeconds;
  readonly clusterName: string;
  readonly propertyId?: string | null;
  readonly hook: string;
  readonly segments: ReadonlyArray<VideoScriptSegment>;
  readonly cta: string;
  readonly hashtags: ReadonlyArray<string>;
  readonly utmCampaign: string;
  readonly whatsappLindaUrl: string;
}

export interface SocialGuardViolation {
  readonly code:
    | 'AEG_043_P_PRIVACY'
    | 'AEG_043_P_BRANDING'
    | 'RERA_PERMIT_LOCK'
    | 'AEG_043_P_PRIVATE_FIELD'
    | 'AEG_043_P_OWNER_CONTACT'
    | 'AEG_043_P_AGENCY_BRANDING'
    | 'RERA_TRAKHEESI_MISSING'
    | 'RERA_FORM_A_UNSIGNED';
  readonly field: string;
  readonly message: string;
  readonly matchedTerm?: string;
}

export interface SocialGuardResult {
  readonly ok: boolean;
  readonly violations: ReadonlyArray<SocialGuardViolation>;
  readonly utmCampaign?: string;
  readonly whatsappLindaUrl?: string;
  readonly status?: string;
  readonly sanitizedCaption?: string;
  readonly whatsappCtaUrl?: string;
}

export interface SocialRoasMetrics {
  readonly adSpendAed: number;
  readonly impressions: number;
  readonly clicks: number;
  readonly leadsGenerated: number;
  readonly viewingsBooked: number;
  readonly closedDealsCount: number;
  readonly grossCommissionAed: number;
  readonly cplAed: number;
  readonly leadToViewingRatePct: number;
  readonly viewingToCloseRatePct: number;
  readonly roasMultiplier: number;
  readonly netCommissionAed: number;
}

export interface BatchVideoScriptRequestItem {
  readonly clusterName: string;
  readonly propertyId?: string | null;
  readonly propertyType?: string;
  readonly bedrooms?: number;
  readonly priceAed?: number;
  readonly keyFeature?: string;
  readonly trakheesiPermitNo?: string | null;
  readonly formAStatus?: string | null;
}

export interface BatchVideoScriptResultItem {
  readonly index: number;
  readonly clusterName: string;
  readonly propertyId: string | null;
  readonly script: ShortVideoScript;
  readonly guard: SocialGuardResult;
  readonly reraReady: boolean;
}

export type VideoScriptDTO = ShortVideoScript;

export interface GenerateVideoScriptRequest {
  readonly platform?: 'REEL' | 'TIKTOK';
  readonly durationSec?: VideoDurationSeconds;
  readonly clusterName: string;
  readonly propertyId?: string | null;
  readonly propertyType?: string;
  readonly bedrooms?: number;
  readonly lifestyleHighlight?: string;
}

export interface SocialAccountDTO {
  readonly id: string;
  readonly platform: SocialPlatform;
  readonly handle: string;
  readonly displayName: string;
  readonly isActive: boolean;
  readonly status?: string;
}

export interface SocialPostDTO {
  readonly id: string;
  readonly platform: SocialPlatform;
  readonly format: SocialPostFormat;
  readonly status: SocialPostStatus;
  readonly caption: string;
  readonly trakheesiPermitNo?: string | null;
  readonly formAStatus?: string | null;
  readonly utmCampaign?: string | null;
  readonly approvedBy?: string | null;
  readonly videoScriptJson?: string | null;
  readonly propertyId?: string | null;
  readonly publishedAt?: Date | string | null;
}

export interface SocialCampaignMetricDTO {
  readonly id: string;
  readonly postId: string;
  readonly adSpendAed: number;
  readonly impressions: number;
  readonly clicks: number;
  readonly leadsGenerated: number;
  readonly viewingsBooked: number;
  readonly closedDealsCount: number;
  readonly grossCommissionAed: number;
  readonly closedDealsRevenue?: number;
}

