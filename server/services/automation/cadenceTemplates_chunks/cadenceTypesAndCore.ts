/**
 * Cadence Templates — Pre-built follow-up sequences by lead tier
 *
 * Each cadence defines a series of timed steps with channel, delay, and template.
 * Delays are in milliseconds from the PREVIOUS step (not from sequence start).
 *
 * Tier mapping (from Lead Scoring Engine):
 *   hot      → score ≥ 80  → aggressive, multi-channel, fast
 *   warm     → score 60-79 → moderate pace, 2-3 channels
 *   cold     → score < 60  → slow drip, email-first
 *   inactive → score < 30  → re-engagement attempt, then archive
 */

// ─── Types ──────────────────────────────────────────────────────────────

export type Channel = 'whatsapp' | 'email' | 'call' | 'sms';

export interface CadenceStep {
  stepNumber: number;
  channel: Channel;
  delayMs: number; // ms after previous step
  templateName: string; // message template key
  description: string; // human-readable description
  fallbackChannel?: Channel; // if primary fails, try this
}

export interface CadenceTemplate {
  cadenceType: string;
  name: string;
  description: string;
  totalSteps: number;
  steps: CadenceStep[];
  /** Max days before auto-completing this sequence (safety net) */
  maxDurationDays: number;
}

// ─── Time helpers ───────────────────────────────────────────────────────

export const MINUTE = 60 * 1000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

// ─── HOT LEAD CADENCE ──────────────────────────────────────────────────
// Score ≥ 80 — High intent, needs fast response
// Total span: ~25 hours

export const HOT_CADENCE: CadenceTemplate = {
  cadenceType: 'hot',
  name: 'Hot Lead — Rapid Engagement',
  description:
    'Aggressive multi-channel follow-up for high-scoring leads. First touch within 5 minutes.',
  totalSteps: 4,
  maxDurationDays: 3,
  steps: [
    {
      stepNumber: 1,
      channel: 'whatsapp',
      delayMs: 5 * MINUTE,
      templateName: 'hot_initial_whatsapp',
      description: 'Immediate WhatsApp — introduce agent, confirm interest',
      fallbackChannel: 'sms',
    },
    {
      stepNumber: 2,
      channel: 'email',
      delayMs: 1 * HOUR,
      templateName: 'hot_property_details_email',
      description: 'Property details email with brochure and pricing',
      fallbackChannel: 'whatsapp',
    },
    {
      stepNumber: 3,
      channel: 'call',
      delayMs: 4 * HOUR,
      templateName: 'hot_call_schedule',
      description: 'Phone call — schedule viewing or discuss needs',
    },
    {
      stepNumber: 4,
      channel: 'whatsapp',
      delayMs: 24 * HOUR,
      templateName: 'hot_followup_whatsapp',
      description: 'Next-day WhatsApp — viewing reminder or re-engagement',
      fallbackChannel: 'email',
    },
  ],
};

// ─── WARM LEAD CADENCE ─────────────────────────────────────────────────
// Score 60-79 — Interested but not urgent
// Total span: ~8 days

export const WARM_CADENCE: CadenceTemplate = {
  cadenceType: 'warm',
  name: 'Warm Lead — Steady Nurture',
  description: 'Balanced follow-up for interested leads. Space out touches to avoid pressure.',
  totalSteps: 4,
  maxDurationDays: 14,
  steps: [
    {
      stepNumber: 1,
      channel: 'whatsapp',
      delayMs: 1 * HOUR,
      templateName: 'warm_initial_whatsapp',
      description: 'WhatsApp introduction — share relevant listings',
      fallbackChannel: 'email',
    },
    {
      stepNumber: 2,
      channel: 'email',
      delayMs: 24 * HOUR,
      templateName: 'warm_market_update_email',
      description: 'Email — market update, matching properties',
    },
    {
      stepNumber: 3,
      channel: 'whatsapp',
      delayMs: 72 * HOUR,
      templateName: 'warm_check_in_whatsapp',
      description: 'WhatsApp check-in — new listings, availability',
      fallbackChannel: 'sms',
    },
    {
      stepNumber: 4,
      channel: 'call',
      delayMs: 7 * DAY,
      templateName: 'warm_call_consultation',
      description: 'Phone call — offer consultation, understand timeline',
    },
  ],
};

// ─── COLD LEAD CADENCE ─────────────────────────────────────────────────
// Score < 60 — Low engagement, needs slow drip
// Total span: ~30 days → ends in archive recommendation

export const COLD_CADENCE: CadenceTemplate = {
  cadenceType: 'cold',
  name: 'Cold Lead — Slow Drip',
  description:
    'Low-frequency follow-up for cold leads. Email-first approach to avoid intrusiveness.',
  totalSteps: 4,
  maxDurationDays: 45,
  steps: [
    {
      stepNumber: 1,
      channel: 'email',
      delayMs: 24 * HOUR,
      templateName: 'cold_initial_email',
      description: 'Email — soft introduction, value proposition',
    },
    {
      stepNumber: 2,
      channel: 'whatsapp',
      delayMs: 7 * DAY,
      templateName: 'cold_value_whatsapp',
      description: 'WhatsApp — market insight, special offer',
      fallbackChannel: 'email',
    },
    {
      stepNumber: 3,
      channel: 'email',
      delayMs: 14 * DAY,
      templateName: 'cold_reengagement_email',
      description: 'Email — re-engagement with new listings or price drops',
    },
    {
      stepNumber: 4,
      channel: 'email',
      delayMs: 30 * DAY,
      templateName: 'cold_archive_email',
      description: 'Final email — archive notice, opt-in to stay subscribed',
    },
  ],
};
