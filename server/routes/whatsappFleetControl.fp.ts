/**
 * whatsappFleetControl.fp.ts — Pure validation, canonical sim-0..N session ID normalization,
 * UNDER_REVIEW / sim-0 protection guards, and masked response formatters for WhatsApp SIM Fleet control routes.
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
  isReservedSovereignMasterDigits,
  isReservedUnderReviewDigits,
  parseCanonicalSimIndex,
} from '../services/whatsapp/fleet/fleetCanonicalIndex.fp.js';
import {
  MASTER_ALIASES_LOWER,
  SOVEREIGN_MASTER_DIGITS,
  SOVEREIGN_MASTER_SIM_ID,
  SOVEREIGN_MASTER_SIM_INDEX,
} from '../services/whatsapp/fleet/fleetRoles.constants.js';
import { fleetRolePolicyService } from '../services/whatsapp/fleet/fleetRolePolicy.service.js';
import { normalizeCanonicalSimSession } from '../services/whatsapp/sessionIdCodec.fp.js';
import { FLEET_MASTER_SESSION_ID } from '../services/whatsapp/fleet.constants.js';

const DEFAULT_COOLDOWN_FALLBACK_MS = 5 * 60_000;
const REQUIRED_DEFAULT_SUBDIRS: ReadonlyArray<readonly [subdir: string, issueCode: string]> = [
  ['IndexedDB', 'MISSING_INDEXED_DB'],
  ['Local Storage', 'MISSING_LOCAL_STORAGE'],
];

export type FleetControlProtectionResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly statusCode: 403 | 409; readonly code: string; readonly error: string };

export function resolveFleetSessionId(simId: string): string {
  const trimmed = simId.trim();
  const canonicalSim = normalizeCanonicalSimSession(trimmed);
  if (canonicalSim) {
    return canonicalSim;
  }

  const masterAcc = loadPoolAccountsConfig().find(
    (acc) => acc.sessionId === FLEET_MASTER_SESSION_ID || normalizePhoneDigits(acc.phoneNumber) === SOVEREIGN_MASTER_DIGITS,
  );
  const masterDigits = normalizePhoneDigits(masterAcc?.phoneNumber ?? SOVEREIGN_MASTER_DIGITS);
  const canonicalMasterSessionId = `session-${masterDigits}`;

  if (trimmed === FLEET_MASTER_SESSION_ID || trimmed === 'master') {
    return canonicalMasterSessionId;
  }
  const digits = normalizePhoneDigits(trimmed);
  if (digits && (digits === masterDigits || (digits.length === 4 && masterDigits.endsWith(digits)))) {
    return canonicalMasterSessionId;
  }
  return trimmed.startsWith('session-') ? trimmed : `session-${digits}`;
}

export function isSovereignMasterControlTarget(simIdOrPhone: string): boolean {
  const trimmed = String(simIdOrPhone ?? '').trim();
  if (!trimmed) return false;
  if (MASTER_ALIASES_LOWER.has(trimmed.toLowerCase())) return true;
  const parsedIdx = parseCanonicalSimIndex(trimmed);
  if (parsedIdx === SOVEREIGN_MASTER_SIM_INDEX) return true;
  if (isReservedSovereignMasterDigits(trimmed)) return true;
  const digits = normalizePhoneDigits(trimmed);
  if (digits.length === 4 && SOVEREIGN_MASTER_DIGITS.endsWith(digits)) return true;
  return fleetRolePolicyService.getPolicyBySimSync(trimmed)?.simIndex === SOVEREIGN_MASTER_SIM_INDEX;
}

export function isUnderReviewControlTarget(simIdOrPhone: string): boolean {
  const trimmed = String(simIdOrPhone ?? '').trim();
  if (!trimmed) return false;
  if (isSimUnderReview(trimmed) || isReservedUnderReviewDigits(trimmed)) return true;
  if (parseCanonicalSimIndex(trimmed) === 11) return true;
  return fleetRolePolicyService.isSimUnderReviewSync(trimmed);
}

export async function isUnderReviewControlTargetAsync(simIdOrPhone: string): Promise<boolean> {
  await fleetRolePolicyService.ensureBootstrapped();
  return isUnderReviewControlTarget(simIdOrPhone);
}

export async function resolveControlMutationProtection(params: {
  readonly simId: string;
  readonly role?: unknown;
  readonly phoneNumber?: unknown;
  readonly confirmPrimaryMasterChange?: boolean;
}): Promise<FleetControlProtectionResult> {
  await fleetRolePolicyService.ensureBootstrapped();
  return validateControlMutationProtection(params);
}

export interface SanitizedPoolAccountDTO {
  readonly id: string;
  readonly simIndex?: number;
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
    simIndex?: number;
    phoneNumber?: string;
    sessionId: string;
    displayName: string;
    role: string;
    simTier: string;
    hourlyLimit: number;
  },
>(account: T): SanitizedPoolAccountDTO {
  const maskedMsisdn = maskPhoneLast4(account.phoneNumber ?? account.sessionId ?? account.id);
  const safeSessionId =
    /^session-\d{7,15}$/.test(account.sessionId)
      ? account.simIndex !== undefined
        ? `session-sim-${account.simIndex}`
        : `session-${maskedMsisdn}`
      : account.sessionId;
  // AEG-051: Fail-closed allowlist DTO projection (never spread raw account objects)
  return {
    id: account.id,
    ...(account.simIndex !== undefined ? { simIndex: account.simIndex } : {}),
    sessionId: safeSessionId,
    displayName: account.displayName,
    role: account.role,
    simTier: account.simTier,
    hourlyLimit: account.hourlyLimit,
    maskedMsisdn,
  };
}

export function validateControlMutationProtection(params: {
  readonly simId: string;
  readonly role?: unknown;
  readonly phoneNumber?: unknown;
  readonly confirmPrimaryMasterChange?: boolean;
}): FleetControlProtectionResult {
  if (isUnderReviewControlTarget(params.simId)) {
    return {
      ok: false,
      statusCode: 409,
      code: 'SIM_UNDER_REVIEW',
      error: `SIM ${maskPhoneLast4(params.simId)} is UNDER_REVIEW and locked`,
    };
  }

  if (isSovereignMasterControlTarget(params.simId)) {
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
        error: 'sim-0 (SOVEREIGN_MASTER) is permanently locked and cannot be downgraded or reassigned.',
      };
    }
  }

  return { ok: true };
}

function safeGetVaultStatus(sessionId: string) {
  try {
    return sessionVaultService.getVaultStatus(sessionId);
  } catch (err) {
    log.warn('safeGetVaultStatus failed', { sessionId, err });
    return {
      hasGolden: false,
      hasPrevious: false,
      hasLatest: false,
      golden: null,
      previous: null,
      latest: null,
    };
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
    (acc.simIndex !== undefined ? fleetRolePolicyService.getPolicyBySimSync(acc.simIndex) : null) ??
    fleetRolePolicyService.getPolicyBySimSync(acc.id) ??
    fleetRolePolicyService.getPolicyBySimSync(acc.phoneNumber);
  const sessionId = policy?.sessionId || acc.sessionId || `session-${digits}`;
  const vault = safeGetVaultStatus(sessionId);
  const generationCount = [vault.hasGolden, vault.hasPrevious, vault.hasLatest].filter(Boolean).length;
  const inCooldown = lindaMultiSimPool.isSimInCooldown(acc.phoneNumber);
  const live = liveAccounts.find((la) => normalizePhoneDigits(la.phoneNumber) === digits);
  const masked = maskPhoneLast4(acc.phoneNumber);
  const baseStatus = !inCooldown && live?.isConnected ? 'READY' : 'DISCONNECTED';
  const status =
    policy?.approvalStatus === 'UNDER_REVIEW'
      ? 'UNDER_REVIEW'
      : resolveEffectiveSimStatus(acc.phoneNumber, baseStatus);
  const probState = fleetProbationService.getSimState(
    acc.phoneNumber,
    status === 'UNDER_REVIEW' ? 'UNDER_REVIEW' : 'STANDARD',
  );
  const isPrimaryMaster =
    policy?.simIndex === SOVEREIGN_MASTER_SIM_INDEX ||
    digits === SOVEREIGN_MASTER_DIGITS ||
    acc.sessionId === FLEET_MASTER_SESSION_ID ||
    acc.id === SOVEREIGN_MASTER_SIM_ID;
  const inspected = inspectSimVaultStatus(backupRoot, quarantineRoot, sessionId);
  const latestIso = vault.latest?.createdAt ?? vault.golden?.createdAt ?? null;
  const vaultStatus =
    inspected.verifiedSnapshots > 0 || generationCount === 0
      ? inspected
      : {
          verifiedSnapshots: generationCount,
          quarantinedCount: inspected.quarantinedCount,
          lastVerifiedAtMs: latestIso ? Date.parse(latestIso) : null,
        };

  return {
    simId: masked,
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

export function inspectVaultGenerations(vault: {
  hasLatest?: boolean;
  hasPrevious?: boolean;
  hasGolden?: boolean;
}): string[] {
  const generationsAvailable: string[] = [];
  if (vault.hasLatest) generationsAvailable.push('latest');
  if (vault.hasPrevious) generationsAvailable.push('previous');
  if (vault.hasGolden) generationsAvailable.push('golden');
  return generationsAvailable;
}

export function inspectSessionDirIssues(
  sessionId: string,
  generationsAvailable: string[],
  backupExists: boolean,
): string[] {
  const issues: string[] = [];
  if (generationsAvailable.length === 0 && !backupExists) {
    issues.push('NO_VAULT_GENERATIONS_FOUND');
  }

  const sessionDir = path.resolve(LINDA_SESSIONS_PATH, sessionId);
  if (fs.existsSync(sessionDir)) {
    const defaultDir = path.join(sessionDir, 'Default');
    for (const [subdir, issueCode] of REQUIRED_DEFAULT_SUBDIRS) {
      if (!fs.existsSync(path.join(defaultDir, subdir))) issues.push(issueCode);
    }
    if (fs.existsSync(path.join(sessionDir, 'SingletonLock'))) {
      issues.push('SINGLETON_LOCK_CONTAMINATION');
    }
  }
  return issues;
}

export function formatVaultVerifyResponse(
  simId: string,
  generationsAvailable: string[],
  issues: string[],
  latestVerifiedAt: string | null,
  backupExists: boolean,
) {
  return {
    simId: maskPhoneLast4(simId),
    valid: issues.length === 0 && (generationsAvailable.length > 0 || backupExists),
    generationsAvailable,
    latestVerifiedAt,
    issues,
  };
}
