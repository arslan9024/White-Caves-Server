/**
 * lindaPoolConnectionManager.fp.ts — Pure functional helpers for LindaPoolConnectionManager
 * AEG-042 (<350 lines) | AEG-046 (Pure FP) | AEG-043-P
 */

import path from 'node:path';
import { toDigitsOnly, toE164 } from '../../../shared/contracts/phoneNumber.fp.js';
import { LINDA_SESSIONS_PATH } from '../../config/env.js';
import {
  formatPhoneSessionId,
  isReservedUnderReviewDigits,
  maskMsisdnAeg043p,
  normalizePhoneDigits as normalizeCanonicalPhoneDigits,
  resolveCanonicalAuthDir,
} from './fleet/fleetCanonicalIndex.fp.js';
import {
  CANONICAL_AUTH_ROOT_DIR,
  CANONICAL_BACKUPS_ROOT_DIR,
  CANONICAL_PHONE_DIGITS_REGEX,
} from './fleet/fleetRoles.constants.js';
import { isSimUnderReview } from './fleet/fleetTelemetryPayload.fp.js';
import { FLEET_MASTER_PHONE_DIGITS } from './fleet.constants.js';
import { WhatsAppEngineStatus } from './WhatsAppEngine.js';
import type { PoolAccountConfig } from './lindaPoolAccountsConfig.js';
import type {
  AccountConnectSummary,
  AccountQrResult,
  ResolvedAccountPaths,
} from './lindaPoolConnectionManager.types.js';

export function toCanonicalDigits(raw: string): string {
  const canonical = normalizeCanonicalPhoneDigits(raw);
  if (canonical) return canonical;
  const e164 = toE164(raw);
  return e164 ? toDigitsOnly(e164) : raw.replace(/\D/g, '');
}

export function isCanonicalPhoneDigits(digits: string): boolean {
  return CANONICAL_PHONE_DIGITS_REGEX.test(digits);
}

export function buildSynthesizedPoolAccount(
  phoneDigits: string,
  sessionId?: string,
): PoolAccountConfig {
  const isMaster = phoneDigits === FLEET_MASTER_PHONE_DIGITS;
  return {
    id: phoneDigits,
    phoneNumber: `+${phoneDigits}`,
    sessionId: sessionId || `session-${phoneDigits}`,
    displayName: maskMsisdnAeg043p(phoneDigits),
    role: isMaster ? 'master' : 'servant',
    simTier: isMaster ? 'PRIMARY_MASTER_CLOSER' : 'HUNTER_OUTREACH',
    hourlyLimit: isMaster ? 40 : 25,
  };
}

export function resolveAccountPaths(account: PoolAccountConfig): ResolvedAccountPaths {
  const phoneDigits = toCanonicalDigits(account.phoneNumber || account.id);
  const authRoot = path.resolve(
    process.cwd(),
    process.env.WWEBJS_AUTH_ROOT || CANONICAL_AUTH_ROOT_DIR,
  );
  const backupsRoot = path.resolve(
    process.cwd(),
    process.env.WWEBJS_BACKUPS_ROOT || CANONICAL_BACKUPS_ROOT_DIR,
  );
  if (isCanonicalPhoneDigits(phoneDigits)) {
    return {
      phoneDigits,
      sessionId: formatPhoneSessionId(phoneDigits),
      sessionDir: resolveCanonicalAuthDir(authRoot, phoneDigits),
      authRoot,
      backupsRoot,
    };
  }
  const sessionId = account.sessionId || `session-${phoneDigits}`;
  return {
    phoneDigits,
    sessionId,
    sessionDir: path.resolve(LINDA_SESSIONS_PATH, sessionId),
    authRoot: path.resolve(LINDA_SESSIONS_PATH),
    backupsRoot,
  };
}

export function isPoolAccountUnderReview(
  account: PoolAccountConfig,
  checkPolicyUnderReview: (identifier: string) => boolean,
): boolean {
  const digits = toCanonicalDigits(account.phoneNumber || account.id);
  return (
    isReservedUnderReviewDigits(digits) ||
    isSimUnderReview(digits) ||
    checkPolicyUnderReview(digits || account.id)
  );
}

export function checkPairingCooldownWindow(
  lastRequestedMs: number | undefined,
  nowMs: number,
  cooldownMs = 60_000,
): { readonly allowed: true } | { readonly allowed: false; readonly retryAfterSec: number } {
  if (!lastRequestedMs) return { allowed: true };
  const elapsedMs = nowMs - lastRequestedMs;
  if (elapsedMs >= cooldownMs) return { allowed: true };
  return { allowed: false, retryAfterSec: Math.ceil((cooldownMs - elapsedMs) / 1000) };
}

export function buildConnectSummary(
  account: PoolAccountConfig,
  phoneDigits: string,
  status: WhatsAppEngineStatus,
  isConnected: boolean,
  qrAvailable: boolean,
): AccountConnectSummary {
  return {
    account: maskMsisdnAeg043p(account.phoneNumber),
    phoneDigits,
    displayName: account.displayName,
    simTier: account.simTier,
    status,
    isConnected,
    qrAvailable,
  };
}

export function buildEmptyQrResponse(
  maskedPhone: string,
  simTier: string,
  isConnected: boolean,
  status: WhatsAppEngineStatus,
): AccountQrResult {
  return {
    phoneNumber: maskedPhone,
    simTier,
    isConnected,
    status,
    qrCode: null,
    rawQr: null,
    message: isConnected
      ? 'Already paired and connected'
      : 'Initializing — retry in 2–5 seconds after calling connect',
  };
}
