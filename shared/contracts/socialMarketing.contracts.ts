/**
 * ============================================================================
 * FLOOR 02 SOCIAL MARKETING, VIDEO & ATTRIBUTION CONTRACTS (AEGIS V6.1)
 * ============================================================================
 * Shared DTOs & constants for White-Caves-Server, White-Caves-Frontend,
 * White-Caves-Web, and Aegis-Sterling.
 */

export const SOCIAL_PLATFORMS = [
  'INSTAGRAM',
  'FACEBOOK',
  'TIKTOK',
  'LINKEDIN',
  'X',
] as const;

export type SocialPlatform = (typeof SOCIAL_PLATFORMS)[number];

export const SOCIAL_POST_FORMATS = [
  'STATIC',
  'CAROUSEL',
  'REEL',
  'TIKTOK_VIDEO',
] as const;

export type SocialPostFormat = (typeof SOCIAL_POST_FORMATS)[number];

export const SOCIAL_POST_STATUSES = [
  'DRAFT',
  'PENDING_APPROVAL',
  'SCHEDULED',
  'PUBLISHED',
  'REJECTED',
] as const;

export type SocialPostStatus = (typeof SOCIAL_POST_STATUSES)[number];

export const VIDEO_SCRIPT_DURATIONS = [15, 30, 60] as const;
export type VideoScriptDurationSeconds = (typeof VIDEO_SCRIPT_DURATIONS)[number];

export const DAMAC_HILLS_2_CLUSTERS = [
  'Victoria',
  'Centaury',
  'Primrose',
  'Vardon',
  'Amargo',
  'Claret',
  'Just Cavalli',
  'Coursetia',
  'Pacifica',
  'Albizia',
] as const;

export type DamacHills2Cluster = (typeof DAMAC_HILLS_2_CLUSTERS)[number];

export interface VideoScriptSegmentDTO {
  readonly order: number;
  readonly section: 'HOOK' | 'LIFESTYLE_HIGHLIGHT' | 'PROPERTY_SPECS' | 'WHATSAPP_CTA';
  readonly durationSeconds: number;
  readonly visualCue: string;
  readonly voiceover: string;
  readonly onScreenText: string;
}

export interface VideoScriptDTO {
  readonly cluster: string;
  readonly durationSeconds: VideoScriptDurationSeconds;
  readonly format: 'REEL' | 'TIKTOK_VIDEO';
  readonly title: string;
  readonly segments: readonly VideoScriptSegmentDTO[];
  readonly hashtags: readonly string[];
  readonly whatsappCtaUrl: string;
}

export interface SocialAccountDTO {
  readonly id: string;
  readonly platform: SocialPlatform;
  readonly handle: string;
  readonly displayName: string;
  readonly status: 'ACTIVE' | 'PAUSED' | 'DISCONNECTED';
  readonly accessScope: string;
}

export interface SocialCampaignMetricDTO {
  readonly id: string;
  readonly socialPostId: string;
  readonly impressions: number;
  readonly clicks: number;
  readonly leadsGenerated: number;
  readonly closedDealsRevenue: number;
  readonly recordedAt: string;
}

export interface SocialPostDTO {
  readonly id: string;
  readonly accountId?: string | null;
  readonly platform: SocialPlatform;
  readonly format: SocialPostFormat;
  readonly status: SocialPostStatus;
  readonly caption: string;
  readonly videoScriptJson?: VideoScriptDTO | null;
  readonly propertyId?: string | null;
  readonly trakheesiPermitNo?: string | null;
  readonly formAStatus?: string | null;
  readonly utmCampaign: string;
  readonly scheduledAt?: string | null;
  readonly publishedAt?: string | null;
  readonly approvedBy?: string | null;
  readonly rejectionReason?: string | null;
  readonly idempotencyKey?: string | null;
  readonly metrics?: readonly SocialCampaignMetricDTO[];
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface SocialGuardViolation {
  readonly code:
    | 'AEG_043_P_PRIVATE_FIELD'
    | 'AEG_043_P_OWNER_CONTACT'
    | 'AEG_043_P_AGENCY_BRANDING'
    | 'RERA_TRAKHEESI_MISSING'
    | 'RERA_FORM_A_UNSIGNED';
  readonly field: 'caption' | 'videoScript' | 'trakheesiPermitNo' | 'formAStatus';
  readonly message: string;
  readonly matchedTerm?: string;
}

export interface SocialGuardResult {
  readonly ok: boolean;
  readonly status: 'VALID' | 'BLOCKED';
  readonly violations: readonly SocialGuardViolation[];
  readonly sanitizedCaption: string;
}

export interface GenerateVideoScriptRequest {
  readonly cluster: string;
  readonly durationSeconds: VideoScriptDurationSeconds;
  readonly format: 'REEL' | 'TIKTOK_VIDEO';
  readonly bedrooms?: number;
  readonly propertyType?: string;
  readonly priceAed?: number;
  readonly utmCampaign?: string;
}

export interface SocialAnalyticsSummaryDTO {
  readonly totalPosts: number;
  readonly publishedPosts: number;
  readonly scheduledPosts: number;
  readonly pendingApprovalPosts: number;
  readonly totalImpressions: number;
  readonly totalClicks: number;
  readonly totalLeadsGenerated: number;
  readonly totalClosedDealsRevenue: number;
  readonly topPosts: readonly {
    readonly id: string;
    readonly platform: SocialPlatform;
    readonly format: SocialPostFormat;
    readonly utmCampaign: string;
    readonly leadsGenerated: number;
    readonly closedDealsRevenue: number;
  }[];
}
