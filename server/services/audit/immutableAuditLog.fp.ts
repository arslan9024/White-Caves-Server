/**
 * immutableAuditLog.fp.ts — Pure FP (AEG-046)
 * Immutable AuditLog diffing & AEG-043-P masking for:
 * - Listing price edits
 * - Campaign launches
 * - MD privacy unmask events
 * Zero I/O imports.
 */

export type ImmutableAuditAction =
  | 'LISTING_PRICE_EDIT'
  | 'CAMPAIGN_LAUNCH'
  | 'MD_PRIVACY_UNMASK';

export interface ImmutableAuditEntry {
  readonly id: string;
  readonly action: ImmutableAuditAction;
  readonly actorId: string;
  readonly targetId: string;
  readonly before: Record<string, unknown> | null;
  readonly after: Record<string, unknown> | null;
  readonly timestamp: string;
  readonly immutable: true;
}

const SENSITIVE_KEY_PATTERN = /(phone|mobile|email|passport|emirates|eid|token|secret)/i;

function maskSensitiveValue(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  if (trimmed.length <= 4) return '****';
  return `${trimmed.slice(0, 2)}***${trimmed.slice(-2)}`;
}

/**
 * Recursively masks sensitive PII fields in before/after audit payloads.
 */
export function maskAuditPayload(
  payload: Record<string, unknown> | null | undefined
): Record<string, unknown> | null {
  if (!payload) return null;
  const masked: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(payload)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      masked[key] = maskSensitiveValue(val);
    } else if (val && typeof val === 'object' && !Array.isArray(val)) {
      masked[key] = maskAuditPayload(val as Record<string, unknown>);
    } else {
      masked[key] = val;
    }
  }
  return masked;
}

/**
 * Creates a frozen, immutable AuditLog entry with masked before/after diffs.
 */
export function createImmutableAuditEntry(params: {
  id: string;
  action: ImmutableAuditAction;
  actorId: string;
  targetId: string;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  timestamp?: string;
}): ImmutableAuditEntry {
  return Object.freeze({
    id: params.id,
    action: params.action,
    actorId: params.actorId,
    targetId: params.targetId,
    before: maskAuditPayload(params.before),
    after: maskAuditPayload(params.after),
    timestamp: params.timestamp || new Date(0).toISOString(),
    immutable: true as const,
  });
}
