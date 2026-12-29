/**
 * socketAuth.fp.ts — Pure FP helpers for Socket.io handshake JWT extraction,
 * role-based `admin:fleet` room authorization, and AEG-043-P payload scrubbing.
 * AEG-042 (<350 lines) | AEG-046 (Pure FP: zero I/O, classes, or mutable state)
 */

import { decodeJwt } from '../auth/services/jwtVerifier.service.js';
import type { JwtPayload } from '../auth/contracts/auth.types.js';
import { resolveBackendRole } from '../middleware/rbacRoles.js';

export const ADMIN_FLEET_ROOM = 'admin:fleet';
export const CRM_ROOM = 'crm';
export const FLEET_ADMIN_CANONICAL_ROLES: ReadonlySet<string> = new Set(['owner', 'admin']);

const MASKED_PHONE_FALLBACK = '***0000';
const MAX_SCRUB_DEPTH = 10;

const SENSITIVE_KEY_PATTERN =
  /(token|secret|password|apikey|api_key|authorization|cookie|privatekey|private_key)/i;

const EXPLICIT_PHONE_KEY_PATTERN =
  /^(phone|phonenumber|phone_number|phonee164|msisdn|simphone|customerphone|maskedphone|maskedmsisdn)$/i;

const JID_OR_ROUTING_PHONE_KEY_PATTERN = /^(from|to|jid)$/i;

const EXEMPT_NON_PHONE_KEYS = new Set([
  'sha256',
  'snapshotsha256',
  'msisdnhash',
  'id',
  'phonedigits',
  'sessionid',
  'timestamp',
  'createdat',
  'updatedat',
  'approvedat',
  'snapshotupdatedat',
  'generatedat',
  'lastsnapshotat',
]);

const UUID_OR_HEX_OR_PHONE_RE =
  /(\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b|(?<![0-9a-fA-F])[0-9a-fA-F]{32}(?![0-9a-fA-F])|(?<![0-9a-fA-F])[0-9a-fA-F]{64}(?![0-9a-fA-F]))|((?<![0-9a-fA-F])(?:\+?\d{7,15}(?:@(?:c\.us|s\.whatsapp\.net))?)(?![0-9a-fA-F]))/gi;

export interface HandshakeLike {
  auth?: { token?: unknown };
  headers?: { authorization?: unknown };
}

export interface SocketJwtClaims {
  id: string;
  email?: string;
  role: string;
  canonicalRole: string;
  departmentId: string;
}

export interface HandshakeAuthResult {
  authenticated: boolean;
  isFleetAdmin: boolean;
  user: SocketJwtClaims | null;
}

export function extractHandshakeToken(handshake: HandshakeLike | null | undefined): string | null {
  const rawAuthToken = handshake?.auth?.token;
  if (typeof rawAuthToken === 'string') {
    const trimmed = rawAuthToken.trim();
    const withoutBearer = /^bearer\s+/i.test(trimmed)
      ? trimmed.replace(/^bearer\s+/i, '').trim()
      : trimmed;
    if (withoutBearer.length > 0) {
      return withoutBearer;
    }
  }

  const rawAuthHeader = handshake?.headers?.authorization;
  if (typeof rawAuthHeader === 'string') {
    const match = rawAuthHeader.trim().match(/^bearer\s+(.+)$/i);
    if (match && match[1]) {
      const headerToken = match[1].trim();
      if (headerToken.length > 0) {
        return headerToken;
      }
    }
  }

  return null;
}

export function isFleetAdminRole(role: unknown): boolean {
  if (typeof role !== 'string') return false;
  const trimmed = role.trim().toLowerCase();
  if (!trimmed) return false;
  const canonical = resolveBackendRole(trimmed);
  return FLEET_ADMIN_CANONICAL_ROLES.has(canonical);
}

export function verifySocketJwtClaims(token: string): SocketJwtClaims | null {
  if (typeof token !== 'string' || !token.trim()) return null;
  try {
    const decoded = decodeJwt(token.trim()) as JwtPayload & { departmentId?: unknown };
    const rawUserId = decoded?.id || decoded?.sub;
    const rawRole = decoded?.role;
    if (!rawUserId || typeof rawRole !== 'string' || !rawRole.trim()) {
      return null;
    }
    const role = rawRole.trim();
    const canonicalRole = resolveBackendRole(role);
    const email =
      typeof decoded.email === 'string' && decoded.email.trim().length > 0
        ? decoded.email.trim()
        : undefined;
    const departmentId =
      typeof decoded.departmentId === 'string' && decoded.departmentId.trim().length > 0
        ? decoded.departmentId.trim()
        : 'default';

    return {
      id: String(rawUserId),
      ...(email ? { email } : {}),
      role,
      canonicalRole,
      departmentId,
    };
  } catch {
    return null;
  }
}

export function evaluateHandshakeAuth(
  handshake: HandshakeLike | null | undefined,
  verifyTokenFn: (token: string) => SocketJwtClaims | null = verifySocketJwtClaims,
): HandshakeAuthResult {
  const token = extractHandshakeToken(handshake);
  if (!token) {
    return { authenticated: false, isFleetAdmin: false, user: null };
  }

  let claims: SocketJwtClaims | null = null;
  try {
    claims = verifyTokenFn(token);
  } catch {
    claims = null;
  }

  if (!claims) {
    return { authenticated: false, isFleetAdmin: false, user: null };
  }

  return {
    authenticated: true,
    isFleetAdmin: isFleetAdminRole(claims.role),
    user: claims,
  };
}

function maskPhoneValue(raw: unknown): string {
  const digits = String(raw ?? '').replace(/\D/g, '');
  if (digits.length >= 4) {
    return `***${digits.slice(-4)}`;
  }
  return MASKED_PHONE_FALLBACK;
}

function maskPhoneMentions(text: string): string {
  if (!text) return '';
  return text.replace(
    UUID_OR_HEX_OR_PHONE_RE,
    (fullMatch: string, skipDigestOrUuid?: string, phoneMatch?: string) => {
      if (skipDigestOrUuid) return skipDigestOrUuid;
      if (phoneMatch) return maskPhoneValue(phoneMatch);
      return fullMatch;
    },
  );
}

function looksLikePhoneOrJid(value: string): boolean {
  if (/@(?:c\.us|s\.whatsapp\.net)$/i.test(value)) return true;
  const digits = value.replace(/\D/g, '');
  return digits.length >= 7 || (value.startsWith('***') && digits.length >= 4);
}

export function scrubAdminFleetPayload(
  payload: unknown,
  depth = 0,
  seen: WeakSet<object> = new WeakSet<object>(),
): unknown {
  if (payload === null || payload === undefined) {
    return payload;
  }
  if (typeof payload === 'string') {
    return maskPhoneMentions(payload);
  }
  if (typeof payload !== 'object') {
    return payload;
  }
  if (payload instanceof Date) {
    return payload;
  }
  if (depth >= MAX_SCRUB_DEPTH || seen.has(payload)) {
    return undefined;
  }

  seen.add(payload);

  if (Array.isArray(payload)) {
    return payload.map((item) => scrubAdminFleetPayload(item, depth + 1, seen));
  }

  const output: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(payload as Record<string, unknown>)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      continue;
    }

    const lowerKey = key.toLowerCase();
    if (EXEMPT_NON_PHONE_KEYS.has(lowerKey)) {
      output[key] =
        value !== null && typeof value === 'object'
          ? scrubAdminFleetPayload(value, depth + 1, seen)
          : value;
      continue;
    }

    if (typeof value === 'string' || typeof value === 'number') {
      if (EXPLICIT_PHONE_KEY_PATTERN.test(key)) {
        output[key] = maskPhoneValue(value);
        continue;
      }
      if (JID_OR_ROUTING_PHONE_KEY_PATTERN.test(key)) {
        const strValue = String(value);
        output[key] = looksLikePhoneOrJid(strValue) ? maskPhoneValue(strValue) : value;
        continue;
      }
      output[key] = typeof value === 'string' ? maskPhoneMentions(value) : value;
      continue;
    }

    output[key] = scrubAdminFleetPayload(value, depth + 1, seen);
  }

  return output;
}
