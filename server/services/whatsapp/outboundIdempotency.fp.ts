// server/services/whatsapp/outboundIdempotency.fp.ts
// Pure FP outbound campaign dispatch idempotency key builder.
import crypto from 'node:crypto';

/**
 * Builds a deterministic SHA-256 idempotency key from
 * (campaignId, normalizedPhone, templateBody) to prevent double-texting leads.
 */
export function buildOutboundIdempotencyKey(
  campaignId: string,
  normalizedPhone: string,
  templateBody: string
): string {
  const templateHash = crypto
    .createHash('sha256')
    .update(templateBody.trim())
    .digest('hex')
    .slice(0, 16);

  const raw = `${campaignId.trim()}|${normalizedPhone.trim()}|${templateHash}`;
  return crypto.createHash('sha256').update(raw).digest('hex');
}
