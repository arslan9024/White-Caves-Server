import crypto from 'node:crypto';

export type PrivacyOverrideScope = 'HUB' | 'SANCTUM';

export interface UnmaskTokenPayload {
  readonly actorId: string;
  readonly scope: PrivacyOverrideScope;
  readonly exp: number;
}

export interface PrivacyResult<T> {
  readonly ok: boolean;
  readonly status: 'UNMASKED' | 'MASKED' | 'EXPIRED' | 'INVALID';
  readonly data?: T;
  readonly error?: string;
}

const DEFAULT_TTL_MINUTES = 15;
const MAX_TTL_MINUTES = 60;

function getSigningSecret(): string {
  return process.env.JWT_SECRET || process.env.SESSION_SECRET || 'aegis-md-unmask-dev-secret';
}

export function clampTtlMinutes(ttlMinutes?: number): number {
  if (!ttlMinutes || Number.isNaN(ttlMinutes) || ttlMinutes <= 0) {
    return DEFAULT_TTL_MINUTES;
  }
  return Math.min(Math.floor(ttlMinutes), MAX_TTL_MINUTES);
}

export function signUnmaskToken(params: {
  readonly actorId: string;
  readonly scope: PrivacyOverrideScope;
  readonly ttlMinutes?: number;
}): { readonly token: string; readonly expiresAt: Date } {
  const ttl = clampTtlMinutes(params.ttlMinutes);
  const expiresAt = new Date(Date.now() + ttl * 60_000);
  const payload: UnmaskTokenPayload = {
    actorId: params.actorId,
    scope: params.scope,
    exp: expiresAt.getTime(),
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getSigningSecret()).update(encoded).digest('base64url');
  return {
    token: `${encoded}.${sig}`,
    expiresAt,
  };
}

export function verifyUnmaskToken(token?: string): PrivacyResult<UnmaskTokenPayload> {
  if (!token || !token.includes('.')) {
    return { ok: false, status: 'MASKED', error: 'No unmask token provided' };
  }
  const [encoded, sig] = token.split('.');
  if (!encoded || !sig) {
    return { ok: false, status: 'INVALID', error: 'Malformed unmask token' };
  }
  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return { ok: false, status: 'INVALID', error: 'Invalid unmask token signature' };
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as UnmaskTokenPayload;
    if (!parsed.exp || Date.now() > parsed.exp) {
      return { ok: false, status: 'EXPIRED', error: 'Unmask token expired' };
    }
    return { ok: true, status: 'UNMASKED', data: parsed };
  } catch {
    return { ok: false, status: 'INVALID', error: 'Corrupt unmask token payload' };
  }
}

export function maskAeg043PValue(value: string | null | undefined, keepChars = 2): string {
  if (!value) return '•••';
  const trimmed = value.trim();
  if (trimmed.length <= keepChars) return '•••';
  return `${trimmed.slice(0, keepChars)}${'•'.repeat(Math.min(6, trimmed.length - keepChars))}`;
}

export function maskHubPreviewRecord<T extends Record<string, unknown>>(
  record: T,
  unmasked: boolean
): T {
  if (unmasked) return record;
  const copy: Record<string, unknown> = { ...record };
  for (const key of ['unitNumber', 'plotNumber', 'dewaNumber', 'ownerContact', 'phone', 'email']) {
    if (typeof copy[key] === 'string') {
      copy[key] = maskAeg043PValue(copy[key] as string);
    }
  }
  return copy as T;
}
