/**
 * whatsappFleetControl.fp.ts — Pure validation, canonical phoneDigits session ID normalization,
 * UNDER_REVIEW / Sovereign Master protection guards, and masked response formatters for WhatsApp SIM Fleet control routes.
 * AEG-042 (<350 lines) | AEG-043-P (masked identifiers) | AEG-046 (OOP/FP)
 */

import fs from 'node:fs';
import path from 'node:path';
import { createLogger } from '../utils/logger.js';
import { LINDA_SESSIONS_PATH } from '../config/env.js';

const log = createLogger('whatsappFleetControl');
import { resolveSessionRoots } from '../services/whatsapp/sessionPaths.service.js';
import { lindaMultiSimPool, normalizePhoneDigits } from '../services/whatsapp/LindaMultiSimPoolService.js';
import { loadPoolAccountsConfig } from '../services/whatsapp/lindaPoolAccountsConfig.js';
import { sessionVaultService } from '../services/whatsapp/recovery/sessionVault.service.js';
import {
  isSimUnderReview,
  maskPhoneLast4,
  resolveEffectiveSimStatus,
  type FleetSimHealthEntry,
} from '../services/whatsapp/fleet/fleetTelemetryPayload.fp.js';
import { fleetProbationService } from '../services/whatsapp/fleet/fleetProbation.service.js';
import { computeNextGstWindowOpenMs, isWithinGstCurfew } from '../services/whatsapp/fleet/fleetPacingProbation.fp.js';
import { inspectSimVaultStatus, QUARANTINE_DIR_NAME } from '../services/whatsapp/sessionVaultIntegrity.service.js';
import { deduplicateFleetSims } from '../services/whatsapp/fleet/fleetDeduplicator.fp.js';
import {
  isDoublePrefixedSessionId,
  isReservedSovereignMasterDigits,
  isReservedUnderReviewDigits,
  isSovereignMasterPhone,
  normalizePhoneDigits as normalizeCanonicalPhoneDigits,
} from '../services/whatsapp/fleet/fleetCanonicalIndex.fp.js';
import {
  CANONICAL_PHONE_DIGITS_REGEX,
  MASTER_ALIASES_LOWER,
  SOVEREIGN_MASTER_DIGITS,
} from '../services/whatsapp/fleet/fleetRoles.constants.js';
import { fleetRolePolicyService } from '../services/whatsapp/fleet/fleetRolePolicy.service.js';
import { FLEET_MASTER_SESSION_ID } from '../services/whatsapp/fleet.constants.js';

const DEFAULT_COOLDOWN_FALLBACK_MS = 5 * 60_000;
const REQUIRED_DEFAULT_SUBDIRS: ReadonlyArray<readonly [subdir: string, issueCode: string]> = [
  ['IndexedDB', 'MISSING_INDEXED_DB'],
  ['Local Storage', 'MISSING_LOCAL_STORAGE'],
];

export type FleetControlProtectionResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly statusCode: 403 | 409; readonly code: string; readonly error: string };

export function resolveFleetSessionId(phoneOrSession: string): string {
  const trimmed = String(phoneOrSession ?? '').trim();
  if (!trimmed || isDoublePrefixedSessionId(trimmed) || /^(?:session-)?sim-/i.test(trimmed)) {
    return '';
  }

  const accounts = loadPoolAccountsConfig();
  const masterAcc = accounts.find(
    (acc) =>
      acc.sessionId === FLEET_MASTER_SESSION_ID ||
      normalizeCanonicalPhoneDigits(acc.phoneNumber) === SOVEREIGN_MASTER_DIGITS,
  );
  const masterDigits =
    normalizeCanonicalPhoneDigits(masterAcc?.phoneNumber ?? SOVEREIGN_MASTER_DIGITS) ??
    SOVEREIGN_MASTER_DIGITS;
  const canonicalMasterSessionId = `session-${masterDigits}`;

  const lower = trimmed.toLowerCase();
  if (
    lower === FLEET_MASTER_SESSION_ID ||
    lower === 'master' ||
    (/^\d{4}$/.test(trimmed) && masterDigits.endsWith(trimmed))
  ) {
    return canonicalMasterSessionId;
  }

  if (trimmed.includes('*')) {
    const suffix = trimmed.replace(/^session-/i, '').replace(/^\*+/, '');
    if (/^\d{4,}$/.test(suffix)) {
      if (masterDigits.endsWith(suffix)) {
        return canonicalMasterSessionId;
      }
      const matches = accounts
        .map((acc) => normalizeCanonicalPhoneDigits(acc.phoneNumber))
        .filter((d): d is string => d !== null && d.endsWith(suffix));
      if (matches.length === 1) {
        return `session-${matches[0]}`;
      }
    }
    return '';
  }

  const canonicalDigits = normalizeCanonicalPhoneDigits(trimmed, masterDigits);
  if (!canonicalDigits || !CANONICAL_PHONE_DIGITS_REGEX.test(canonicalDigits)) {
    return '';
  }
  return `session-${canonicalDigits}`;
}

export function isSovereignMasterControlTarget(phoneOrSession: string): boolean {
  const trimmed = String(phoneOrSession ?? '').trim();
  if (!trimmed) return false;
  if (MASTER_ALIASES_LOWER.has(trimmed.toLowerCase())) return true;
  if (isSovereignMasterPhone(trimmed) || isReservedSovereignMasterDigits(trimmed)) return true;
  const digits = normalizePhoneDigits(trimmed);
  if (digits.length === 4 && SOVEREIGN_MASTER_DIGITS.endsWith(digits)) return true;
  return fleetRolePolicyService.getPolicyBySimSync(trimmed)?.roleTier === 'SOVEREIGN_MASTER';
}

export function isUnderReviewControlTarget(phoneOrSession: string): boolean {
  const trimmed = String(phoneOrSession ?? '').trim();
  if (!trimmed) return false;
  if (isSimUnderReview(trimmed) || isReservedUnderReviewDigits(trimmed)) return true;
  return fleetRolePolicyService.isSimUnderReviewSync(trimmed);
}

export async function isUnderReviewControlTargetAsync(phoneOrSession: string): Promise<boolean> {
  await fleetRolePolicyService.ensureBootstrapped();
  return isUnderReviewControlTarget(phoneOrSession);
}

export async function resolveControlMutationProtection(params: {
  readonly phoneDigits: string;
  readonly role?: unknown;
  readonly phoneNumber?: unknown;
  readonly confirmPrimaryMasterChange?: boolean;
}): Promise<FleetControlProtectionResult> {
  await fleetRolePolicyService.ensureBootstrapped();
  return validateControlMutationProtection(params);
}

export interface SanitizedPoolAccountDTO {
  readonly id: string;
  readonly phoneDigits: string;
  readonly sessionId: string;
  readonly displayName: string;
  readonly role: string;
  readonly simTier: string;
  readonly hourlyLimit: number;
  readonly maskedMsisdn: string;
}

export function sanitizePoolAccountAeg043p<
  T extends {
    id: string;
    phoneNumber?: string;
    sessionId: string;
    displayName: string;
    role: string;
    simTier: string;
    hourlyLimit: number;
  },
>(account: T): SanitizedPoolAccountDTO {
  const phoneDigits =
    normalizeCanonicalPhoneDigits(account.phoneNumber ?? account.sessionId ?? account.id) ??
    account.id.replace(/\D/g, '');
  const maskedMsisdn = maskPhoneLast4(account.phoneNumber ?? account.sessionId ?? account.id);
  const safeSessionId = /^session-\d{7,15}$/.test(account.sessionId)
    ? account.sessionId
    : `session-${phoneDigits || maskedMsisdn}`;
  // AEG-051: Fail-closed allowlist DTO projection (never spread raw account objects)
  return {
    id: account.id,
    phoneDigits,
    sessionId: safeSessionId,
    displayName: account.displayName,
    role: account.role,
    simTier: account.simTier,
    hourlyLimit: account.hourlyLimit,
    maskedMsisdn,
  };
}

export function validateControlMutationProtection(params: {
  readonly phoneDigits: string;
  readonly role?: unknown;
  readonly phoneNumber?: unknown;
  readonly confirmPrimaryMasterChange?: boolean;
}): FleetControlProtectionResult {
  if (isUnderReviewControlTarget(params.phoneDigits)) {
    return {
      ok: false,
      statusCode: 409,
      code: 'SIM_UNDER_REVIEW',
      error: `SIM ${maskPhoneLast4(params.phoneDigits)} is UNDER_REVIEW and locked`,
    };
  }

  if (isSovereignMasterControlTarget(params.phoneDigits)) {
    const requestedRole = typeof params.role === 'string' ? params.role.trim().toLowerCase() : undefined;
    const requestedPhoneDigits =
      params.phoneNumber !== undefined ? normalizePhoneDigits(String(params.phoneNumber)) : undefined;
    const isDowngrade = requestedRole !== undefined && requestedRole !== 'master' && requestedRole !== 'sovereign_master';
    const isPhoneChange =
      requestedPhoneDigits !== undefined && requestedPhoneDigits !== SOVEREIGN_MASTER_DIGITS;

    if (isDowngrade || isPhoneChange || params.confirmPrimaryMasterChange) {
      return {
        ok: false,
        statusCode: 403,
        code: 'SOVEREIGN_MASTER_LOCKED',
        error: 'SOVEREIGN_MASTER (***0056) is permanently locked and cannot be downgraded or reassigned.',
      };
    }
  }

  return { ok: true };
}

function safeGetVaultStatus(sessionId: string) {
  if (!sessionId || /^(?:session-)?sim-/i.test(sessionId)) {
    return { hasGolden: false, hasPrevious: false, hasLatest: false, golden: null, previous: null, latest: null };
  }
  try {
    return sessionVaultService.getVaultStatus(sessionId);
  } catch (err) {
    log.warn('safeGetVaultStatus failed', { sessionId, err });
    return { hasGolden: false, hasPrevious: false, hasLatest: false, golden: null, previous: null, latest: null };
  }
}

function buildSingleFleetEntry(
  acc: ReturnType<typeof loadPoolAccountsConfig>[number],
  liveAccounts: ReturnType<typeof lindaMultiSimPool.listPoolAccounts>,
  curfew: ReturnType<typeof isWithinGstCurfew>,
  backupRoot: string,
  quarantineRoot: string,
): FleetSimHealthEntry & { phoneE164?: string } {
  const digits = normalizePhoneDigits(acc.phoneNumber);
  const policy =
    fleetRolePolicyService.getPolicyBySimSync(digits) ??
    fleetRolePolicyService.getPolicyBySimSync(acc.id) ??
    fleetRolePolicyService.getPolicyBySimSync(acc.phoneNumber);
  const sessionId =
    resolveFleetSessionId(policy?.sessionId ?? '') ||
    resolveFleetSessionId(acc.sessionId ?? '') ||
    (digits ? `session-${digits}` : '');
  const vault = safeGetVaultStatus(sessionId);
  const generationCount = [vault.hasGolden, vault.hasPrevious, vault.hasLatest].filter(Boolean).length;
  const inCooldown = lindaMultiSimPool.isSimInCooldown(acc.phoneNumber);
  const live = liveAccounts.find((la) => normalizePhoneDigits(la.phoneNumber) === digits);
  const masked = maskPhoneLast4(acc.phoneNumber);
  const baseStatus = !inCooldown && live?.isConnected ? 'READY' : 'DISCONNECTED';
  const status = policy?.approvalStatus === 'UNDER_REVIEW' ? 'UNDER_REVIEW' : resolveEffectiveSimStatus(acc.phoneNumber, baseStatus);
  const probState = fleetProbationService.getSimState(acc.phoneNumber, status === 'UNDER_REVIEW' ? 'UNDER_REVIEW' : 'STANDARD');
  const isPrimaryMaster = policy?.roleTier === 'SOVEREIGN_MASTER' || isSovereignMasterPhone(digits) || acc.sessionId === FLEET_MASTER_SESSION_ID;
  const inspected = inspectSimVaultStatus(backupRoot, quarantineRoot, sessionId);
  const latestIso = vault.latest?.createdAt ?? vault.golden?.createdAt ?? null;
  const vaultStatus = inspected.verifiedSnapshots > 0 || generationCount === 0
    ? inspected
    : { verifiedSnapshots: generationCount, quarantinedCount: inspected.quarantinedCount, lastVerifiedAtMs: latestIso ? Date.parse(latestIso) : null };

  return {
    phoneDigits: digits,
    maskedPhone: masked,
    phoneE164: `+${digits}`,
    ...(isPrimaryMaster ? { role: 'MASTER', tier: 'PRIMARY_MASTER' } : {}),
    status,
    cooldownUntil: inCooldown ? new Date(Date.now() + DEFAULT_COOLDOWN_FALLBACK_MS).toISOString() : null,
    dailyOutboundCount: probState.sentToday,
    consecutiveErrors: 0,
    healthScore: inCooldown ? 70 : 100,
    curfewActive: curfew.curfewActive,
    curfewWindowGst: curfew.curfewWindowGst,
    sentToday: probState.sentToday,
    dailyLimit: probState.dailyLimit,
    pacingMode: probState.pacingMode,
    consecutiveCleanSends: probState.consecutiveCleanSends,
    recoveryThreshold: probState.recoveryThreshold,
    nextEligibleAtMs: curfew.curfewActive ? computeNextGstWindowOpenMs() : probState.nextEligibleAtMs,
    vaultStatus,
    vault: {
      lastSnapshotAt: latestIso,
      generationCount,
      checksumValid: Boolean(vault.latest?.sha256 || vault.golden?.sha256),
    },
  };
}

export function buildCurrentFleetEntries(): FleetSimHealthEntry[] {
  const curfew = isWithinGstCurfew();
  const liveAccounts = lindaMultiSimPool.listPoolAccounts();
  const backupRoot = resolveSessionRoots(path.resolve(LINDA_SESSIONS_PATH, '..')).backupRoot;
  const quarantineRoot = path.resolve(LINDA_SESSIONS_PATH, '..', QUARANTINE_DIR_NAME);
  const entries = loadPoolAccountsConfig().map((acc) =>
    buildSingleFleetEntry(acc, liveAccounts, curfew, backupRoot, quarantineRoot),
  );
  const deduped = deduplicateFleetSims(entries);
  return deduped.map(({ phoneE164: _dropPhoneE164, ...safe }) => safe as FleetSimHealthEntry);
}

export function inspectVaultGenerations(vault: { hasLatest?: boolean; hasPrevious?: boolean; hasGolden?: boolean }): string[] {
  const generationsAvailable: string[] = [];
  if (vault.hasLatest) generationsAvailable.push('latest');
  if (vault.hasPrevious) generationsAvailable.push('previous');
  if (vault.hasGolden) generationsAvailable.push('golden');
  return generationsAvailable;
}

export function inspectSessionDirIssues(sessionId: string, generationsAvailable: string[], backupExists: boolean): string[] {
  const issues: string[] = [];
  if (generationsAvailable.length === 0 && !backupExists) issues.push('NO_VAULT_GENERATIONS_FOUND');
  const sessionDir = path.resolve(LINDA_SESSIONS_PATH, sessionId);
  if (fs.existsSync(sessionDir)) {
    const defaultDir = path.join(sessionDir, 'Default');
    for (const [subdir, issueCode] of REQUIRED_DEFAULT_SUBDIRS) {
      if (!fs.existsSync(path.join(defaultDir, subdir))) issues.push(issueCode);
    }
    if (fs.existsSync(path.join(sessionDir, 'SingletonLock'))) issues.push('SINGLETON_LOCK_CONTAMINATION');
  }
  return issues;
}

export function formatVaultVerifyResponse(
  phoneDigitsOrSession: string,
  generationsAvailable: string[],
  issues: string[],
  latestVerifiedAt: string | null,
  backupExists: boolean,
) {
  const digits = normalizeCanonicalPhoneDigits(phoneDigitsOrSession) ?? phoneDigitsOrSession.replace(/\D/g, '');
  return {
    phoneDigits: digits,
    maskedPhone: maskPhoneLast4(digits || phoneDigitsOrSession),
    valid: issues.length === 0 && (generationsAvailable.length > 0 || backupExists),
    generationsAvailable,
    latestVerifiedAt,
    issues,
  };
}
