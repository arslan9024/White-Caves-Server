import { MINUTE, HOUR, DAY, CadenceTemplate, HOT_CADENCE, WARM_CADENCE, COLD_CADENCE } from './cadenceTypesAndCore.js';
import { MESSAGE_TEMPLATES } from './cadenceMessages.js';

// ─── NEW CADENCE TEMPLATES ─────────────────────────────────────────────

export const NEW_LEAD_7DAY_NURTURE: CadenceTemplate = {
  cadenceType: 'new_lead_7day_nurture',
  name: 'New Lead 7-Day Nurture',
  description: 'Drip campaign to engage new leads within 7 days',
  totalSteps: 3,
  maxDurationDays: 10,
  steps: [
    {
      stepNumber: 1,
      channel: 'whatsapp',
      delayMs: 1 * DAY,
      templateName: 'new_lead_nurture_d1',
      description: 'Day 1 WhatsApp',
    },
    {
      stepNumber: 2,
      channel: 'email',
      delayMs: 2 * DAY,
      templateName: 'new_lead_nurture_d3',
      description: 'Day 3 Email',
    },
    {
      stepNumber: 3,
      channel: 'call',
      delayMs: 4 * DAY,
      templateName: 'new_lead_nurture_d7',
      description: 'Day 7 Call',
    },
  ],
};

export const LEASE_RENEWAL_90DAY: CadenceTemplate = {
  cadenceType: 'lease_renewal_90day',
  name: 'Lease Renewal 90-Day Notice',
  description: 'Lease renewal tracking sequence (90, 60, 30, 7 days out)',
  totalSteps: 4,
  maxDurationDays: 100,
  steps: [
    {
      stepNumber: 1,
      channel: 'email',
      delayMs: 1 * MINUTE,
      templateName: 'lease_renewal_90d',
      description: '90-day Email notice',
    },
    {
      stepNumber: 2,
      channel: 'email',
      delayMs: 30 * DAY,
      templateName: 'lease_renewal_60d',
      description: '60-day Email notice',
    },
    {
      stepNumber: 3,
      channel: 'whatsapp',
      delayMs: 30 * DAY,
      templateName: 'lease_renewal_30d',
      description: '30-day WhatsApp notice',
    },
    {
      stepNumber: 4,
      channel: 'call',
      delayMs: 23 * DAY,
      templateName: 'lease_renewal_7d',
      description: '7-day Call reminder',
    },
  ],
};

export const POST_VIEWING_48H: CadenceTemplate = {
  cadenceType: 'post_viewing_48h',
  name: 'Post-Viewing 48-Hour Feedback',
  description: 'Request feedback 30 mins and 48 hours after a viewing',
  totalSteps: 2,
  maxDurationDays: 5,
  steps: [
    {
      stepNumber: 1,
      channel: 'whatsapp',
      delayMs: 30 * MINUTE,
      templateName: 'post_viewing_30m',
      description: '30-minute WhatsApp feedback',
    },
    {
      stepNumber: 2,
      channel: 'email',
      delayMs: 2850 * MINUTE,
      templateName: 'post_viewing_48h',
      description: '48-hour Email follow-up',
    },
  ],
};

// ─── Cadence lookup ─────────────────────────────────────────────────────

export const CADENCE_MAP: Record<string, CadenceTemplate> = {
  hot: HOT_CADENCE,
  warm: WARM_CADENCE,
  cold: COLD_CADENCE,
  new_lead_7day_nurture: NEW_LEAD_7DAY_NURTURE,
  lease_renewal_90day: LEASE_RENEWAL_90DAY,
  post_viewing_48h: POST_VIEWING_48H,
};

/**
 * Get the cadence template for a given lead tier.
 * Falls back to cold cadence if tier is unknown.
 */
export function getCadenceForTier(tier: string): CadenceTemplate {
  return CADENCE_MAP[tier] || COLD_CADENCE;
}

/**
 * Resolve template variables for message personalization.
 */
export function resolveTemplate(
  templateKey: string,
  variables: Record<string, string>
): { subject?: string; body: string } | null {
  const template = MESSAGE_TEMPLATES[templateKey];
  if (!template) return null;

  let body = template.body;
  let subject = template.subject;

  for (const [key, value] of Object.entries(variables)) {
    const placeholder = `{{${key}}}`;
    body = body.replaceAll(placeholder, value);
    if (subject) {
      subject = subject.replaceAll(placeholder, value);
    }
  }

  return { subject, body };
}

