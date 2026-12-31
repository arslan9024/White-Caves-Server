/**
 * 1.1 Pure FP Module: Social Lead Qualifier (AEG-046, AEG-043-P)
 * Maps incoming utm_campaign + cluster context into a 3-step WhatsApp
 * qualification flow for DAMAC Hills 2 viewings.
 */

export type QualificationStage =
  | 'STAGE_1_CLUSTER_PREFERENCE'
  | 'STAGE_2_BUDGET_FINANCE'
  | 'STAGE_3_VIEWING_SLOTS'
  | 'CONFIRMED'
  | 'HANDED_OFF';

export type PaymentMethod = 'CASH' | 'MORTGAGE' | 'CHEQUES' | 'UNKNOWN';

export interface SocialLeadContext {
  readonly utmCampaign: string;
  readonly clusterName: string;
  readonly layoutSpecs: string;
  readonly bedrooms?: number;
  readonly budgetAed?: number;
  readonly chequeCount?: number;
  readonly paymentMethod?: PaymentMethod;
  readonly moveInDate?: string;
  readonly proposedSlots: readonly string[];
  readonly selectedSlot?: string;
}

export interface QualificationReply {
  readonly nextStage: QualificationStage;
  readonly message: string;
  readonly qualificationScore: number;
  readonly maskedSensitiveFields: boolean;
}

const HOUSE_OR_PLOT_PATTERN =
  /\b(?:house|villa|unit|plot)\s*(?:no\.?|number|#)?\s*[:#-]?\s*[A-Z0-9-]{2,12}\b/gi;
const DEWA_PATTERN = /\b(?:dewa|premise)\s*(?:no\.?|number|#)?\s*[:#-]?\s*\d{6,12}\b/gi;
const PHONE_PATTERN = /(?:\+971|00971|05\d)[\s-]?\d{2,3}[\s-]?\d{3}[\s-]?\d{4}/g;

/**
 * 1.2 AEG-043-P: Strictly mask house number, plot number, DEWA premise number,
 * and landlord mobile from any outbound automated WhatsApp message.
 */
export function sanitizeOutboundWhatsAppText(rawText: string): {
  readonly text: string;
  readonly masked: boolean;
} {
  let masked = false;
  const replaceWith = (pattern: RegExp, token: string, input: string): string =>
    input.replace(pattern, () => {
      masked = true;
      return token;
    });

  let sanitized = replaceWith(HOUSE_OR_PLOT_PATTERN, '[CLUSTER_UNIT_REDACTED]', rawText);
  sanitized = replaceWith(DEWA_PATTERN, '[DEWA_REDACTED]', sanitized);
  sanitized = replaceWith(PHONE_PATTERN, '[CONTACT_REDACTED]', sanitized);

  return { text: sanitized, masked };
}

/**
 * 1.3 Compute deterministic qualification score (0-100).
 */
export function computeQualificationScore(ctx: SocialLeadContext): number {
  let score = 20; // Arrived via tracked utm_campaign
  if (ctx.clusterName.trim().length > 0 && (ctx.bedrooms ?? 0) > 0) score += 25;
  if ((ctx.budgetAed ?? 0) > 0) score += 25;
  if (ctx.paymentMethod && ctx.paymentMethod !== 'UNKNOWN') score += 15;
  if (ctx.moveInDate && ctx.moveInDate.trim().length > 0) score += 15;
  return Math.min(100, score);
}

/**
 * 1.4 Determine next stage and generate AEG-043-P compliant WhatsApp reply.
 */
export function buildQualificationReply(
  currentStage: QualificationStage,
  ctx: SocialLeadContext,
): QualificationReply {
  const score = computeQualificationScore(ctx);
  const safeCluster = sanitizeOutboundWhatsAppText(ctx.clusterName).text;
  const safeLayout = sanitizeOutboundWhatsAppText(ctx.layoutSpecs).text;

  if (currentStage === 'STAGE_1_CLUSTER_PREFERENCE') {
    const raw = [
      `Hi! Thanks for reaching out from our ${ctx.utmCampaign} feature.`,
      `We have options in ${safeCluster} (${safeLayout}) at DAMAC Hills 2.`,
      `To tailor your shortlist, could you confirm your preferred bedroom count and cluster?`,
    ].join(' ');
    const { text, masked } = sanitizeOutboundWhatsAppText(raw);
    return {
      nextStage: 'STAGE_2_BUDGET_FINANCE',
      message: text,
      qualificationScore: score,
      maskedSensitiveFields: masked,
    };
  }

  if (currentStage === 'STAGE_2_BUDGET_FINANCE') {
    const raw = [
      `Great choice on ${safeCluster} (${safeLayout}).`,
      `What is your target budget (AED), preferred move-in date, and payment plan (cheque count, cash, or mortgage)?`,
    ].join(' ');
    const { text, masked } = sanitizeOutboundWhatsAppText(raw);
    return {
      nextStage: 'STAGE_3_VIEWING_SLOTS',
      message: text,
      qualificationScore: score,
      maskedSensitiveFields: masked,
    };
  }

  if (currentStage === 'STAGE_3_VIEWING_SLOTS') {
    const slotsText =
      ctx.proposedSlots.length > 0
        ? ctx.proposedSlots.slice(0, 3).join(' | ')
        : 'Tomorrow 11:00 AM | Tomorrow 4:00 PM | Saturday 10:30 AM';
    const raw = [
      `Thank you! Here are available DAMAC Hills 2 viewing slots for ${safeCluster} (${safeLayout}):`,
      `${slotsText}.`,
      `Reply with your preferred slot to confirm your viewing.`,
    ].join(' ');
    const { text, masked } = sanitizeOutboundWhatsAppText(raw);
    return {
      nextStage: 'CONFIRMED',
      message: text,
      qualificationScore: score,
      maskedSensitiveFields: masked,
    };
  }

  const confirmedSlot = ctx.selectedSlot ?? ctx.proposedSlots[0] ?? 'your selected time';
  const raw = `Your DAMAC Hills 2 viewing in ${safeCluster} (${safeLayout}) is confirmed for ${confirmedSlot}. Our concierge will share the community gate pass shortly.`;
  const { text, masked } = sanitizeOutboundWhatsAppText(raw);
  return {
    nextStage: 'CONFIRMED',
    message: text,
    qualificationScore: score,
    maskedSensitiveFields: masked,
  };
}
