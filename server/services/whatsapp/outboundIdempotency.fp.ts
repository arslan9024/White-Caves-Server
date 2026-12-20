import crypto from 'node:crypto';

/**
 * Pure FP Outbound WhatsApp Idempotency Key Builder (Point 16).
 * Deduplicates outbound queue jobs by (leadId, campaignId, templateHash, dateBucket)
 * to prevent double-sending on worker restart.
 */

export interface OutboundIdempotencyInput {
  leadId: string;
  campaignId: string;
  templateBody: string;
  now?: Date;
}

export function hashTemplateBody(templateBody: string): string {
  return crypto.createHash('sha256').update(templateBody.trim()).digest('hex').slice(0, 12);
}

export function formatUtcDateBucket(now: Date = new Date(Date.now())): string {
  return now.toISOString().slice(0, 10);
}

export function buildOutboundIdempotencyKey(input: OutboundIdempotencyInput): string {
  const leadId = input.leadId.trim();
  const campaignId = input.campaignId.trim();
  const templateHash = hashTemplateBody(input.templateBody);
  const dateBucket = formatUtcDateBucket(input.now);
  return `${leadId}:${campaignId}:${templateHash}:${dateBucket}`;
}
