/**
 * ============================================================================
 * SHORT-FORM VIDEO SCRIPT GENERATOR — PURE FP (REELS & TIKTOK)
 * ============================================================================
 * Generates 15s / 30s / 60s vertical walkthrough scripts tailored for
 * DAMAC Hills 2 clusters without leaking AEG-043-P private identifiers.
 */

import type {
  GenerateVideoScriptRequest,
  VideoScriptDTO,
  VideoScriptDurationSeconds,
  VideoScriptSegmentDTO,
} from '../../../shared/contracts/socialMarketing.contracts.js';
import { buildDeterministicUtmCampaign } from './socialPostGuard.fp.js';

const CLUSTER_LIFESTYLE_HIGHLIGHTS: Record<string, string> = {
  Victoria: 'quiet family-friendly lanes steps from Malibu Beach & Water Town',
  Centaury: 'lush green parks, shaded walkways, and quick Al Qudra access',
  Primrose: 'bright corner layouts near the community center and sports courts',
  Vardon: 'modern townhouses close to the lazy river and jogging tracks',
  Amargo: 'serene cul-de-sacs with private garden space and community pool access',
  Claret: 'spacious layouts surrounded by landscaped parks and kids play areas',
};

const DURATION_WEIGHTS: Record<
  VideoScriptDurationSeconds,
  readonly [number, number, number, number]
> = {
  15: [3, 4, 4, 4],
  30: [5, 8, 10, 7],
  60: [8, 17, 23, 12],
};

export function generateShortVideoScript(
  req: GenerateVideoScriptRequest
): VideoScriptDTO {
  const cluster = req.cluster.trim() || 'Victoria';
  const duration = req.durationSeconds;
  const [hookSec, lifestyleSec, specsSec, ctaSec] = DURATION_WEIGHTS[duration];
  const bedrooms = req.bedrooms ?? 3;
  const propertyType = req.propertyType?.trim() || 'Townhouse';
  const priceText = req.priceAed
    ? `AED ${req.priceAed.toLocaleString('en-US')}`
    : 'Competitive Market Value';
  const lifestyle =
    CLUSTER_LIFESTYLE_HIGHLIGHTS[cluster] ??
    'resort-style amenities, Malibu Beach, and family parks in DAMAC Hills 2';

  const utmCampaign =
    req.utmCampaign?.trim() ||
    buildDeterministicUtmCampaign({
      platform: req.format === 'TIKTOK_VIDEO' ? 'TIKTOK' : 'INSTAGRAM',
      format: req.format,
      cluster,
      seed: `${duration}s_${bedrooms}br`,
    });

  const whatsappCtaUrl = `https://wa.me/971500000000?text=${encodeURIComponent(
    `Hi Linda, I saw the ${cluster} ${bedrooms}BR ${propertyType} (${utmCampaign}).`
  )}&utm_campaign=${encodeURIComponent(utmCampaign)}`;

  const segments: VideoScriptSegmentDTO[] = [
    {
      order: 1,
      section: 'HOOK',
      durationSeconds: hookSec,
      visualCue: `Vertical 9:16 drone-to-street reveal of ${cluster} Cluster, DAMAC Hills 2.`,
      voiceover: `Looking for a ${bedrooms}-bedroom ${propertyType.toLowerCase()} in ${cluster}, DAMAC Hills 2?`,
      onScreenText: `${cluster.toUpperCase()} • DAMAC HILLS 2`,
    },
    {
      order: 2,
      section: 'LIFESTYLE_HIGHLIGHT',
      durationSeconds: lifestyleSec,
      visualCue: `Smooth gimbal walk past ${cluster} greenery and community amenities.`,
      voiceover: `Enjoy ${lifestyle}.`,
      onScreenText: `Resort Living • ${cluster} Cluster`,
    },
    {
      order: 3,
      section: 'PROPERTY_SPECS',
      durationSeconds: specsSec,
      visualCue: 'Bright living room pan, open kitchen, and landscaped garden view (no unit numbers).',
      voiceover: `${bedrooms} bedrooms, spacious living area, private garden, priced at ${priceText}.`,
      onScreenText: `${bedrooms}BR ${propertyType} • ${priceText}`,
    },
    {
      order: 4,
      section: 'WHATSAPP_CTA',
      durationSeconds: ctaSec,
      visualCue: 'Agent points to WhatsApp link sticker with UTM tracking.',
      voiceover: 'Tap the WhatsApp link to book your private viewing today.',
      onScreenText: 'DM or Tap WhatsApp for Viewing',
    },
  ];

  return {
    cluster,
    durationSeconds: duration,
    format: req.format,
    title: `${cluster} ${bedrooms}BR ${propertyType} (${duration}s ${req.format})`,
    segments,
    hashtags: [
      '#DAMACHills2',
      `#${cluster.replace(/\s+/g, '')}Cluster`,
      '#DubaiRealEstate',
      '#DubaiTownhouses',
    ],
    whatsappCtaUrl,
  };
}
