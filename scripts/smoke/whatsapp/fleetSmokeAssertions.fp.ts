/**
 * fleetSmokeAssertions.fp.ts — Pure functional assertions for WhatsApp fleet live smoke tests.
 * AEG-042 (<350 lines), AEG-046 (pure FP), AEG-043-P (masked phone verification).
 */

export type FleetSmokeState = 'RECOVERING' | 'READY' | 'NEEDS_PAIRING' | 'ERROR' | 'OFFLINE' | string;

export interface RetryAfterResult {
  readonly isRateLimited: boolean;
  readonly retryAfterSeconds: number;
}

export function assertFullSessionId(sessionId: string): void {
  if (!sessionId || sessionId.trim().length === 0) {
    throw new Error('sessionId must be a non-empty string');
  }
  if (sessionId === 'ses' || sessionId.startsWith('ses ') || !sessionId.startsWith('session-')) {
    throw new Error(`Invalid sessionId format: ${sessionId}`);
  }
}

export function assertMaskedPhone(maskedPhone: string): void {
  if (!maskedPhone || typeof maskedPhone !== 'string') {
    throw new Error('Masked phone must be a non-empty string');
  }
  if (!/^\*{3}\d{4}$/.test(maskedPhone)) {
    throw new Error(`AEG-043-P violation: phone must be masked as ***XXXX, got "${maskedPhone}"`);
  }
}

export function assertPairingCodeFormat(code: string): void {
  if (!code || typeof code !== 'string') {
    throw new Error('Pairing code must be a non-empty string');
  }
  const normalized = code.replace(/[-\s]/g, '');
  if (!/^[A-Z0-9]{8}$/i.test(normalized)) {
    throw new Error(`Invalid 8-character alphanumeric pairing code: "${code}"`);
  }
}

export function parseHttp429Cooldown(
  status: number,
  body: Record<string, unknown> | null | undefined,
  retryAfterHeader?: string | null,
): RetryAfterResult {
  if (status !== 429) {
    return { isRateLimited: false, retryAfterSeconds: 0 };
  }
  const bodyRetry = typeof body?.retryAfterSeconds === 'number'
    ? body.retryAfterSeconds
    : typeof body?.retryAfterSec === 'number'
      ? body.retryAfterSec
      : 0;
  const headerRetry = retryAfterHeader ? Number.parseInt(retryAfterHeader, 10) : 0;
  const retryAfterSeconds = Math.max(
    Number.isFinite(bodyRetry) ? bodyRetry : 0,
    Number.isFinite(headerRetry) ? headerRetry : 0,
    1,
  );
  return { isRateLimited: true, retryAfterSeconds };
}

export function assertValidStateTransition(from: FleetSmokeState, to: FleetSmokeState): void {
  if (from === 'RECOVERING' && to !== 'READY' && to !== 'NEEDS_PAIRING' && to !== 'RECOVERING') {
    throw new Error(`Unexpected state transition from ${from} to ${to}`);
  }
}
