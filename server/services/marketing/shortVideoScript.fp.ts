/**
 * ============================================================================
 * SHORT-FORM VIDEO SCRIPT GENERATOR — PURE FP (DAMAC HILLS 2 REELS & TIKTOK)
 * ============================================================================
 * Generates 15s / 30s / 60s vertical video walkthrough scripts without
 * unit/plot/DEWA/owner/agency-brand leaks (AEG-043-P compliant).
 * ============================================================================
 */

import type {
  ShortVideoScript,
  VideoScriptSegment,
} from '../../../../shared/contracts/socialMarketing.contracts.js';
import { buildDeterministicUtmCampaign } from './socialPostGuard.fp.js';

export interface GenerateShortVideoScriptInput {
  readonly durationSec: 15 | 30 | 60;
  readonly platform: 'REEL' | 'TIKTOK_VIDEO';
  readonly clusterName: string;
  readonly bedrooms: number;
  readonly propertyType: string;
  readonly priceLabel: string;
  readonly lifestyleHighlight?: string;
  readonly propertyId?: string | null;
}

const CLUSTER_LIFESTYLE_MAP: Record<string, string> = {
  victoria: 'Steps from Malibu Beach, wave pool, and family parks',
  centaury: 'Lush green walkways, cycling tracks, and community sports courts',
  primrose: 'Quiet cul-de-sac living near the Water Town & Lazy River',
  vardon: 'Modern townhouses minutes from the community mall & gym',
};

function resolveClusterHighlight(
  clusterName: string,
  override?: string,
): string {
  if (override && override.trim().length > 0) {
    return override.trim();
  }
  const key = clusterName.trim().toLowerCase();
  return (
    CLUSTER_LIFESTYLE_MAP[key] ??
    `Resort-style living in ${clusterName}, DAMAC Hills 2`
  );
}

export function generateShortVideoScript(
  input: GenerateShortVideoScriptInput,
): ShortVideoScript {
  const cluster = input.clusterName.trim() || 'DAMAC Hills 2';
  const highlight = resolveClusterHighlight(cluster, input.lifestyleHighlight);
  const utmPlatform = input.platform === 'REEL' ? 'INSTAGRAM' : 'TIKTOK';
  const utmCampaign = buildDeterministicUtmCampaign({
    platform: utmPlatform,
    format: input.platform === 'REEL' ? 'REEL' : 'TIKTOK_VIDEO',
    cluster,
    seed: input.propertyId ?? cluster,
  });

  const hook = `Looking for a ${input.bedrooms}-bedroom ${input.propertyType} in ${cluster}, DAMAC Hills 2?`;

  const segments: VideoScriptSegment[] =
    input.durationSec === 15
      ? [
          {
            sceneIndex: 1,
            durationSec: 4,
            visualCue: `Vertical drone reveal of ${cluster} community entrance`,
            voiceover: hook,
            onScreenText: `${cluster} • ${input.bedrooms}BR ${input.propertyType}`,
          },
          {
            sceneIndex: 2,
            durationSec: 7,
            visualCue: 'Bright living room & landscaped garden walkthrough',
            voiceover: `${highlight}. Priced at ${input.priceLabel}.`,
            onScreenText: `${input.priceLabel} • ${highlight}`,
          },
          {
            sceneIndex: 3,
            durationSec: 4,
            visualCue: 'Sunset patio shot with WhatsApp CTA overlay',
            voiceover: 'Message Linda on WhatsApp now to book your private viewing.',
            onScreenText: 'DM / WhatsApp Linda for Viewing',
          },
        ]
      : input.durationSec === 30
        ? [
            {
              sceneIndex: 1,
              durationSec: 5,
              visualCue: `Fast-cut exterior & ${cluster} cluster signage`,
              voiceover: hook,
              onScreenText: `${cluster}, DAMAC Hills 2`,
            },
            {
              sceneIndex: 2,
              durationSec: 10,
              visualCue: 'Open-plan living, kitchen, and natural light pan',
              voiceover: `Spacious ${input.bedrooms}-bedroom layout designed for modern family living.`,
              onScreenText: `${input.bedrooms} Bedrooms • ${input.propertyType}`,
            },
            {
              sceneIndex: 3,
              durationSec: 10,
              visualCue: 'Community pool, park, and amenities montage',
              voiceover: `${highlight}. Available at ${input.priceLabel}.`,
              onScreenText: `${input.priceLabel}`,
            },
            {
              sceneIndex: 4,
              durationSec: 5,
              visualCue: 'WhatsApp Linda QR / link overlay',
              voiceover: 'Tap the WhatsApp link in bio to schedule a viewing today.',
              onScreenText: 'Tap WhatsApp Link in Bio',
            },
          ]
        : [
            {
              sceneIndex: 1,
              durationSec: 8,
              visualCue: `Cinematic aerial of ${cluster} in DAMAC Hills 2`,
              voiceover: hook,
              onScreenText: `${cluster} • DAMAC Hills 2`,
            },
            {
              sceneIndex: 2,
              durationSec: 18,
              visualCue: 'Full ground-floor tour: foyer, living, dining, kitchen',
              voiceover: `Step inside this ${input.bedrooms}-bedroom ${input.propertyType} with bright open spaces.`,
              onScreenText: `${input.bedrooms}BR ${input.propertyType}`,
            },
            {
              sceneIndex: 3,
              durationSec: 18,
              visualCue: 'Upstairs bedrooms, balcony view, and private garden',
              voiceover: `${highlight}.`,
              onScreenText: highlight,
            },
            {
              sceneIndex: 4,
              durationSec: 10,
              visualCue: 'Community Water Town & sports amenities',
              voiceover: `Listed at ${input.priceLabel} with flexible viewing slots this week.`,
              onScreenText: `${input.priceLabel}`,
            },
            {
              sceneIndex: 5,
              durationSec: 6,
              visualCue: 'Closing shot with WhatsApp Linda CTA',
              voiceover: 'Message Linda on WhatsApp using the link below for floor plans and viewing.',
              onScreenText: 'WhatsApp Linda for Floor Plans',
            },
          ];

  return {
    durationSec: input.durationSec,
    platform: input.platform,
    clusterName: cluster,
    hook,
    segments,
    cta: `Message Linda on WhatsApp (utm_campaign=${utmCampaign})`,
    utmCampaign,
  };
}

