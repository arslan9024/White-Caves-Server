import crypto from 'node:crypto';
import { PDF_VAULT_API_BASE } from './pdfVault.constants';

export interface SignedVaultUrlResult {
  readonly ok: boolean;
  readonly status: 'SIGNED' | 'INVALID_INPUT';
  readonly data?: {
    readonly key: string;
    readonly url: string;
    readonly expiresAtIso: string;
  };
  readonly error?: string;
}

const DEFAULT_TTL_SECONDS = 900;

export function buildSignedVaultUrl(
  fileName: string,
  secret: string,
  ttlSeconds: number = DEFAULT_TTL_SECONDS,
  nowMs: number = Date.now(),
): SignedVaultUrlResult {
  const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
  if (!safeName || !secret) {
    return { ok: false, status: 'INVALID_INPUT', error: 'fileName and secret are required' };
  }
  const expiresAtSec = Math.floor(nowMs / 1000) + Math.max(60, ttlSeconds);
  const key = `secondary-sales/${safeName}`;
  const payload = `${key}:${expiresAtSec}`;
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('hex');
  return {
    ok: true,
    status: 'SIGNED',
    data: {
      key,
      url: `${PDF_VAULT_API_BASE}/${encodeURIComponent(safeName)}?exp=${expiresAtSec}&sig=${sig}`,
      expiresAtIso: new Date(expiresAtSec * 1000).toISOString(),
    },
  };
}

export function verifySignedVaultUrl(
  fileName: string,
  expSec: number,
  sig: string,
  secret: string,
  nowMs: number = Date.now(),
): boolean {
  if (!fileName || !sig || !secret || !Number.isFinite(expSec)) return false;
  if (Math.floor(nowMs / 1000) > expSec) return false;
  const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
  const expected = crypto
    .createHmac('sha256', secret)
    .update(`secondary-sales/${safeName}:${expSec}`)
    .digest('hex');
  if (sig.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
}

export function maskPiiValue(value: string | null | undefined, visibleTail: number = 4): string {
  if (!value) return '***';
  const trimmed = value.trim();
  if (trimmed.length <= visibleTail) return '*'.repeat(trimmed.length);
  return `${'*'.repeat(Math.max(3, trimmed.length - visibleTail))}${trimmed.slice(-visibleTail)}`;
}
