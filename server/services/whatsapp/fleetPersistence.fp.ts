/**
 * fleetPersistence.fp.ts — Pure FP helpers for WhatsApp Fleet Prisma persistence,
 * heartbeat deduplication, 14-day TTL cutoff, and AEG-043-P PII masking/scrubbing.
 * AEG-042 (<350 lines) | AEG-046 (Pure FP — zero I/O, zero Prisma, zero classes) | AEG-043-P
 */

import {
  CANONICAL_SESSION_ID_REGEX,
  CANONICAL_SIM_ID_REGEX,
} from './fleet/fleetRoles.constants.js';

export const HEARTBEAT_DEDUP_WINDOW_MS = 60_000;
export const EVENT_LOG_RETENTION_DAYS = 14;
export const MASKED_PHONE_FALLBACK = '***0000';
export const SENSITIVE_KEY_PATTERN =
  /(token|secret|password|apikey|api_key|authorization|cookie|privatekey|private_key)/i;

const MAX_SCRUB_DEPTH = 10;
const MS_PER_DAY = 86_400_000;

const PHONE_KEY_SET = new Set([
  'phone',
  'phonenumber',
  'phonee164',
  'msisdn',
  'from',
  'to',
  'jid',
  'simphone',
  'senderphone',
  'recipientphone',
]);

const EXEMPT_KEY_SET = new Set([
  'sha256',
  'snapshotsha256',
  'overallsha256',
  'msisdnhash',
  'id',
  'simid',
  'sessionid',
  'timestamp',
  'createdat',
  'updatedat',
  'approvedat',
  'snapshotupdatedat',
  'generatedat',
  'lastsnapshotat',
  'lastheartbeatat',
  'qrissuedat',
  'pairedat',
  'disconnectedat',
  'ratelimiteduntil',
  'nowms',
]);

const UUID_OR_HEX_OR_PHONE_RE =
  /(\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b|(?<![0-9a-fA-F])[0-9a-fA-F]{32}(?![0-9a-fA-F])|(?<![0-9a-fA-F])[0-9a-fA-F]{64}(?![0-9a-fA-F]))|((?<![0-9a-fA-F])(?:\+?\d{7,15}(?:@(?:c\.us|s\.whatsapp\.net))?)(?![0-9a-fA-F]))/gi;

export type WhatsAppSessionStateValue =
  | 'INITIALIZING'
  | 'QR_PENDING'
  | 'AUTHENTICATED'
  | 'READY'
  | 'RATE_LIMITED'
  | 'DISCONNECTED'
  | 'AUTH_FAILURE';

export type FleetPersistenceEventType =
  | 'BOOT'
  | 'QR_ISSUED'
  | 'AUTHENTICATED'
  | 'READY'
  | 'RATE_LIMIT_DETECTED'
  | 'RATE_LIMIT_429'
  | 'DISCONNECTED'
  | 'DISCONNECT'
  | 'AUTH_FAILURE'
  | 'MANUAL_LOGOUT'
  | 'BACKUP_SYNCED'
  | 'VAULT_BACKUP'
  | 'HEARTBEAT_TRANSITION';

export interface NormalizedFleetSessionKeys {
  readonly simId: string;
  readonly sessionId: string;
  readonly authDirPath: string;
}

export function maskPhoneE164(raw: unknown): string {
  if (raw === null || raw === undefined) return MASKED_PHONE_FALLBACK;
  const digits = String(raw).replace(/\D/g, '');
  if (digits.length >= 4) {
    return `***${digits.slice(-4)}`;
  }
  return MASKED_PHONE_FALLBACK;
}

export function maskPhoneMentionsInText(text: string): string {
  if (!text) return '';
  return text.replace(
    UUID_OR_HEX_OR_PHONE_RE,
    (fullMatch: string, skipDigestOrUuid?: string, phoneMatch?: string) => {
      if (skipDigestOrUuid) return skipDigestOrUuid;
      if (phoneMatch) return maskPhoneE164(phoneMatch);
      return fullMatch;
    },
  );
}

function maskSessionIdentifier(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (CANONICAL_SIM_ID_REGEX.test(trimmed) || CANONICAL_SESSION_ID_REGEX.test(trimmed)) {
    return trimmed;
  }
  if (/^\+?\d{4,15}(?:@(?:c\.us|s\.whatsapp\.net))?$/i.test(trimmed)) {
    return maskPhoneE164(trimmed);
  }
  return maskPhoneMentionsInText(trimmed);
}

export function normalizeFleetSessionKeys(input: {
  sessionId?: string;
  simId?: string;
  authDirPath?: string;
}): NormalizedFleetSessionKeys {
  const rawSim = typeof input.simId === 'string' ? input.simId.trim() : '';
  const rawSession = typeof input.sessionId === 'string' ? input.sessionId.trim() : '';
  const rawAuthDir = typeof input.authDirPath === 'string' ? input.authDirPath.trim() : '';

  let simId = maskSessionIdentifier(rawSim);
  let sessionId = maskSessionIdentifier(rawSession);

  if (!simId && CANONICAL_SESSION_ID_REGEX.test(sessionId)) {
    simId = sessionId.slice('session-'.length);
  }
  if (!sessionId && CANONICAL_SIM_ID_REGEX.test(simId)) {
    sessionId = `session-${simId}`;
  }

  if (!simId) simId = sessionId || MASKED_PHONE_FALLBACK;
  if (!sessionId) sessionId = simId;

  const authDirPath = rawAuthDir ? maskPhoneMentionsInText(rawAuthDir) : '';
  return { simId, sessionId, authDirPath };
}

export function scrubSensitiveMetadata(
  input: unknown,
  depth = 0,
  seen: WeakSet<object> = new WeakSet<object>(),
): unknown {
  if (input === null || input === undefined) return input;
  if (typeof input === 'string') return maskPhoneMentionsInText(input);
  if (typeof input === 'number' || typeof input === 'boolean') return input;
  if (input instanceof Date) return input.toISOString();
  if (typeof input !== 'object') return String(input);
  if (depth >= MAX_SCRUB_DEPTH) return '[MaxDepth]';

  if (seen.has(input)) return '[Circular]';
  seen.add(input);

  if (input instanceof Error) {
    return {
      name: input.name,
      message: maskPhoneMentionsInText(input.message),
    };
  }

  if (Array.isArray(input)) {
    return input.map((item) => scrubSensitiveMetadata(item, depth + 1, seen));
  }

  const out: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(input as Record<string, unknown>)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      continue;
    }
    const lowerKey = key.toLowerCase();
    if (PHONE_KEY_SET.has(lowerKey)) {
      out[key] = typeof val === 'string' || typeof val === 'number' ? maskPhoneE164(val) : scrubSensitiveMetadata(val, depth + 1, seen);
      continue;
    }
    if (lowerKey === 'simid' || lowerKey === 'sessionid') {
      out[key] = typeof val === 'string' ? maskSessionIdentifier(val) : val;
      continue;
    }
    if (EXEMPT_KEY_SET.has(lowerKey)) {
      out[key] = typeof val === 'object' && val !== null ? scrubSensitiveMetadata(val, depth + 1, seen) : val;
      continue;
    }
    out[key] = scrubSensitiveMetadata(val, depth + 1, seen);
  }
  return out;
}

export function mapEngineStatusToSessionState(status: string): WhatsAppSessionStateValue {
  switch (String(status ?? '').trim().toUpperCase()) {
    case 'INITIALIZING':
    case 'AUTHENTICATING':
      return 'INITIALIZING';
    case 'QR_PENDING':
    case 'PAIRING_REQUIRED':
      return 'QR_PENDING';
    case 'AUTHENTICATED':
      return 'AUTHENTICATED';
    case 'READY':
      return 'READY';
    case 'RATE_LIMITED':
      return 'RATE_LIMITED';
    case 'UNPAIRED':
    case 'AUTH_FAILURE':
      return 'AUTH_FAILURE';
    case 'ERROR':
    case 'DISCONNECTED':
    case 'RECONNECTING':
    case 'STALE_HEARTBEAT':
    default:
      return 'DISCONNECTED';
  }
}

export function shouldRecordHeartbeat(params: {
  prevState?: string | null;
  nextState: string;
  lastHeartbeatAtMs?: number | null;
  nowMs?: number;
  windowMs?: number;
}): boolean {
  const nowMs = params.nowMs ?? Date.now();
  const windowMs = params.windowMs ?? HEARTBEAT_DEDUP_WINDOW_MS;
  if ((params.prevState ?? null) !== params.nextState) return true;
  if (params.lastHeartbeatAtMs === null || params.lastHeartbeatAtMs === undefined) return true;
  return nowMs - params.lastHeartbeatAtMs >= windowMs;
}

export function computeEventLogCutoffDate(
  now: Date = new Date(Date.now()),
  retentionDays: number = EVENT_LOG_RETENTION_DAYS,
): Date {
  return new Date(now.getTime() - retentionDays * MS_PER_DAY);
}

export interface SanitizedEventPayload {
  readonly sessionId: string;
  readonly simId: string;
  readonly authDirPath: string;
  readonly eventType: string;
  readonly stateBefore: string | null;
  readonly stateAfter: string | null;
  readonly reason: string | null;
  readonly metadata: Record<string, unknown> | null;
}

export function sanitizeEventPayload(input: {
  sessionId: string;
  simId: string;
  eventType: string;
  stateBefore?: string | null;
  stateAfter?: string | null;
  reason?: string | null;
  metadata?: Record<string, unknown> | null;
  authDirPath?: string;
}): SanitizedEventPayload {
  const keys = normalizeFleetSessionKeys({
    sessionId: input.sessionId,
    simId: input.simId,
    authDirPath: input.authDirPath,
  });
  const reason =
    input.reason !== undefined && input.reason !== null
      ? maskPhoneMentionsInText(String(input.reason))
      : null;
  const metadata = input.metadata
    ? (scrubSensitiveMetadata(input.metadata) as Record<string, unknown>)
    : null;

  return {
    sessionId: keys.sessionId,
    simId: keys.simId,
    authDirPath: keys.authDirPath,
    eventType: input.eventType,
    stateBefore: input.stateBefore ?? null,
    stateAfter: input.stateAfter ?? null,
    reason,
    metadata,
  };
}

export function buildSessionLifecycleUpdate(params: {
  eventType: FleetPersistenceEventType;
  stateAfter: string;
  authDirPath: string;
  hostNodeId?: string;
  reason: string | null;
  rateLimitedUntil?: Date | null;
  reconnectAttempts?: number;
  now?: Date;
}): Record<string, unknown> {
  const now = params.now ?? new Date(Date.now());
  const data: Record<string, unknown> = {
    state: params.stateAfter,
    ...(params.authDirPath ? { authDirPath: params.authDirPath } : {}),
    ...(params.hostNodeId ? { hostNodeId: params.hostNodeId } : {}),
    ...(params.reconnectAttempts !== undefined ? { reconnectAttempts: params.reconnectAttempts } : {}),
  };

  if (params.eventType === 'QR_ISSUED') {
    data.qrIssuedAt = now;
  } else if (params.eventType === 'READY') {
    data.pairedAt = now;
    data.lastHeartbeatAt = now;
    data.reconnectAttempts = params.reconnectAttempts ?? 0;
    data.disconnectedAt = null;
    data.disconnectReason = null;
  } else if (params.eventType === 'RATE_LIMIT_429' || params.eventType === 'RATE_LIMIT_DETECTED') {
    data.rateLimitedUntil = params.rateLimitedUntil ?? null;
    data.disconnectedAt = now;
    data.disconnectReason = params.reason;
  } else if (
    params.eventType === 'DISCONNECT' ||
    params.eventType === 'DISCONNECTED' ||
    params.eventType === 'AUTH_FAILURE' ||
    params.eventType === 'MANUAL_LOGOUT'
  ) {
    data.disconnectedAt = now;
    data.disconnectReason = params.reason;
  }
  return data;
}
