/**
 * fleetCanonicalMigration.service.ts — Idempotent planner & injectable FS runner
 * for migrating legacy `.wwebjs_auth/session-*` folders & pool configs to
 * canonical `phoneDigits` (`session-<phoneDigits>`) with strict `UNDER_REVIEW` isolation.
 * AEG-042 (<350 lines) | AEG-046 (Pure planner + injectable FS adapter)
 */

import fs from 'node:fs';
import path from 'node:path';
import {
  formatPhoneSessionId, hashMsisdnSha256, isDoublePrefixedSessionId,
  isReservedSovereignMasterDigits, isReservedUnderReviewDigits, isSovereignMasterPhone,
  maskMsisdnAeg043p, normalizePhoneDigits,
} from './fleetCanonicalIndex.fp.js';
import {
  ALL_FALSE_NINA_FEATURES, ALL_TRUE_NINA_FEATURES, DEFAULT_FEATURES_BY_TIER,
  RETIRED_DOUBLE_PREFIX_DIR, SOVEREIGN_MASTER_DIGITS, SOVEREIGN_MASTER_DISPLAY_NAME,
  SOVEREIGN_MASTER_LOCKED_REASON, UNDER_REVIEW_LOCKED_REASON,
} from './fleetRoles.constants.js';
import type {
  FleetSimPolicyRecord, LegacyMigrationAccountInput, LegacyMigrationExecutionResult,
  LegacyMigrationFsAdapter, LegacyMigrationPlan, LegacyMigrationPlanItem,
} from './fleetRoles.types.js';
import { FLEET_MASTER_SESSION_ID } from '../fleet.constants.js';

export interface PlanCanonicalMigrationInput {
  readonly authRoot: string;
  readonly backupsRoot?: string;
  readonly dirEntries?: readonly string[];
  readonly backupFiles?: readonly string[];
  readonly legacyAccounts?: readonly LegacyMigrationAccountInput[];
  readonly existingPolicies?: readonly FleetSimPolicyRecord[];
  readonly nowIso?: string;
}

export interface ExecuteCanonicalMigrationInput extends PlanCanonicalMigrationInput {
  readonly dryRun?: boolean;
  readonly timestampMs?: number;
  readonly fsAdapter?: LegacyMigrationFsAdapter;
}

interface CandidateIdentity {
  phoneDigits: string;
  sourceDirName: string | null;
  displayName: string;
  isMaster: boolean;
  isUnderReview: boolean;
}

const DEFAULT_FS_ADAPTER: LegacyMigrationFsAdapter = {
  existsSync: (p) => fs.existsSync(p),
  readdirSync: (p) => fs.readdirSync(p),
  isDirectorySync: (p) => fs.statSync(p).isDirectory(),
  mkdirSync: (p) => { fs.mkdirSync(p, { recursive: true }); },
  renameSync: (s, d) => { fs.renameSync(s, d); },
};

const MASTER_ID_ALIASES = new Set([FLEET_MASTER_SESSION_ID, 'master', 'primary', 'session-primary']);
const isMasterAlias = (raw: string): boolean =>
  MASTER_ID_ALIASES.has(raw.trim().toLowerCase()) || isReservedSovereignMasterDigits(raw);

function extractDirDigits(dirName: string): string {
  if (!dirName.startsWith('session-')) return '';
  return normalizePhoneDigits(dirName) ?? '';
}

function collectCandidates(input: PlanCanonicalMigrationInput): {
  candidates: CandidateIdentity[];
  retiredDoublePrefixed: string[];
} {
  const retiredDoublePrefixed: string[] = [];
  const byDigits = new Map<string, CandidateIdentity>();
  const existingDirs = new Set(input.dirEntries ?? []);
  const policyByDigits = new Map<string, FleetSimPolicyRecord>();
  const policyByHash = new Map<string, FleetSimPolicyRecord>();

  for (const p of input.existingPolicies ?? []) {
    policyByDigits.set(p.phoneDigits, p);
    policyByHash.set(p.msisdnHash, p);
  }

  const upsert = (c: CandidateIdentity): void => {
    const prev = byDigits.get(c.phoneDigits);
    if (!prev) { byDigits.set(c.phoneDigits, c); return; }
    byDigits.set(c.phoneDigits, {
      ...prev,
      sourceDirName: prev.sourceDirName ?? c.sourceDirName,
      displayName: prev.displayName || c.displayName,
      isMaster: prev.isMaster || c.isMaster,
      isUnderReview: prev.isUnderReview || c.isUnderReview,
    });
  };

  for (const acc of input.legacyAccounts ?? []) {
    const rawDigits = normalizePhoneDigits(acc.phoneNumber ?? acc.sessionId ?? acc.id ?? '') ?? '';
    const isMaster =
      acc.simTier === 'PRIMARY_MASTER_CLOSER' || acc.role === 'master' ||
      isMasterAlias(acc.id ?? '') || isMasterAlias(acc.sessionId ?? '') || isSovereignMasterPhone(rawDigits);
    const phoneDigits = isMaster ? SOVEREIGN_MASTER_DIGITS : rawDigits;
    if (!phoneDigits) continue;

    const isUnderReview =
      Boolean(acc.underReview) || acc.status?.toUpperCase() === 'UNDER_REVIEW' || isReservedUnderReviewDigits(phoneDigits);
    const matchedPolicy = policyByDigits.get(phoneDigits) ?? policyByHash.get(hashMsisdnSha256(phoneDigits));
    const policyDir = matchedPolicy && existingDirs.has(matchedPolicy.sessionId) ? matchedPolicy.sessionId : null;
    const candidateDir =
      acc.sessionId && existingDirs.has(acc.sessionId) ? acc.sessionId
        : existingDirs.has(`session-${phoneDigits}`) ? `session-${phoneDigits}`
          : isMaster && existingDirs.has(FLEET_MASTER_SESSION_ID) ? FLEET_MASTER_SESSION_ID : policyDir;

    upsert({
      phoneDigits,
      sourceDirName: candidateDir,
      displayName: acc.displayName?.trim() || (isMaster ? SOVEREIGN_MASTER_DISPLAY_NAME : `WhatsApp SIM ${maskMsisdnAeg043p(phoneDigits)}`),
      isMaster,
      isUnderReview,
    });
  }

  for (const dirName of input.dirEntries ?? []) {
    if (isDoublePrefixedSessionId(dirName)) { retiredDoublePrefixed.push(dirName); continue; }
    if (!dirName.startsWith('session-')) continue;
    const dirDigits = extractDirDigits(dirName);
    const isMaster = isMasterAlias(dirName) || isSovereignMasterPhone(dirDigits);
    const phoneDigits = isMaster ? SOVEREIGN_MASTER_DIGITS : dirDigits;
    if (!phoneDigits) continue;

    const matchedPolicy = policyByDigits.get(phoneDigits);
    upsert({
      phoneDigits,
      sourceDirName: dirName,
      displayName: matchedPolicy?.displayName ?? (isMaster ? SOVEREIGN_MASTER_DISPLAY_NAME : `WhatsApp SIM ${maskMsisdnAeg043p(phoneDigits)}`),
      isMaster,
      isUnderReview: isReservedUnderReviewDigits(phoneDigits) || matchedPolicy?.approvalStatus === 'UNDER_REVIEW',
    });
  }

  return { candidates: Array.from(byDigits.values()), retiredDoublePrefixed };
}

function buildPolicy(
  c: CandidateIdentity, sessionId: string, msisdnHash: string,
  maskedMsisdn: string, existing: FleetSimPolicyRecord | undefined, nowIso: string,
): FleetSimPolicyRecord {
  const base = {
    phoneDigits: c.phoneDigits, sessionId, msisdnHash,
    maskedMsisdn: c.isMaster ? maskMsisdnAeg043p(SOVEREIGN_MASTER_DIGITS) : maskedMsisdn,
    displayName: c.isMaster ? c.displayName || SOVEREIGN_MASTER_DISPLAY_NAME : c.displayName,
    snapshotSha256: existing?.snapshotSha256 ?? null, snapshotUpdatedAt: existing?.snapshotUpdatedAt ?? null, updatedAt: nowIso,
  };
  if (c.isMaster) {
    return {
      ...base, phoneDigits: SOVEREIGN_MASTER_DIGITS, roleTier: 'SOVEREIGN_MASTER', approvalStatus: 'APPROVED',
      features: { ...ALL_TRUE_NINA_FEATURES }, isLocked: true, lockedReason: SOVEREIGN_MASTER_LOCKED_REASON,
      approvedByUserId: existing?.approvedByUserId ?? 'SYSTEM_BOOTSTRAP', approvedAt: existing?.approvedAt ?? nowIso,
    };
  }
  if (c.isUnderReview) {
    return {
      ...base, roleTier: existing?.roleTier && existing.roleTier !== 'SOVEREIGN_MASTER' ? existing.roleTier : 'HUNTER',
      approvalStatus: 'UNDER_REVIEW', features: { ...ALL_FALSE_NINA_FEATURES }, isLocked: true,
      lockedReason: UNDER_REVIEW_LOCKED_REASON, approvedByUserId: null, approvedAt: null,
    };
  }
  if (existing) return { ...existing, phoneDigits: c.phoneDigits, sessionId, updatedAt: nowIso };
  return {
    ...base, roleTier: 'HUNTER', approvalStatus: 'PENDING', features: { ...DEFAULT_FEATURES_BY_TIER.HUNTER },
    isLocked: false, lockedReason: null, approvedByUserId: null, approvedAt: null,
  };
}

export function planCanonicalSessionMigration(input: PlanCanonicalMigrationInput): LegacyMigrationPlan {
  const nowIso = input.nowIso ?? new Date(Date.now()).toISOString();
  const existingDirs = new Set(input.dirEntries ?? []);
  const existingByDigits = new Map<string, FleetSimPolicyRecord>();
  const existingByHash = new Map<string, FleetSimPolicyRecord>();
  for (const p of input.existingPolicies ?? []) {
    existingByDigits.set(p.phoneDigits, p);
    existingByHash.set(p.msisdnHash, p);
  }

  const { candidates, retiredDoublePrefixed } = collectCandidates(input);
  const items: LegacyMigrationPlanItem[] = [];
  const policies: FleetSimPolicyRecord[] = [];
  const preservedUnderReview: string[] = [];
  const emittedDigits = new Set<string>();

  for (const badDir of retiredDoublePrefixed) {
    if (isReservedUnderReviewDigits(badDir)) { preservedUnderReview.push(badDir); continue; }
    items.push({
      phoneDigits: null, sessionId: null, sourceDirName: badDir, targetDirName: null, msisdnHash: null,
      maskedMsisdn: maskMsisdnAeg043p(badDir), displayName: badDir, roleTier: null, approvalStatus: null,
      isLocked: false, lockedReason: null, fsAction: 'RETIRE_DOUBLE_PREFIX', policy: null,
    });
  }

  const ordered = [...candidates].sort((a, b) =>
    a.isMaster !== b.isMaster ? (a.isMaster ? -1 : 1) : a.phoneDigits.localeCompare(b.phoneDigits),
  );

  for (const c of ordered) {
    if (emittedDigits.has(c.phoneDigits)) continue;
    emittedDigits.add(c.phoneDigits);

    const rawHash = hashMsisdnSha256(c.phoneDigits);
    const existing = existingByDigits.get(c.phoneDigits) ?? existingByHash.get(rawHash);
    const sessionId = formatPhoneSessionId(c.phoneDigits);
    const msisdnHash = existing?.msisdnHash ?? rawHash;
    const maskedMsisdn = existing?.maskedMsisdn ?? maskMsisdnAeg043p(c.phoneDigits);
    const policy = buildPolicy(c, sessionId, msisdnHash, maskedMsisdn, existing, nowIso);
    policies.push(policy);

    const isUnderReview = c.isUnderReview || policy.approvalStatus === 'UNDER_REVIEW';
    const fsAction: LegacyMigrationPlanItem['fsAction'] = isUnderReview
      ? (preservedUnderReview.push(c.sourceDirName ?? sessionId), 'SKIP_UNDER_REVIEW')
      : existingDirs.has(sessionId) || c.sourceDirName === sessionId ? 'SKIP_EXISTS'
        : c.sourceDirName && existingDirs.has(c.sourceDirName) ? 'MOVE_DIR' : 'NO_SOURCE_DIR';

    items.push({
      phoneDigits: c.phoneDigits, sessionId, sourceDirName: c.sourceDirName, targetDirName: sessionId,
      msisdnHash, maskedMsisdn, displayName: policy.displayName, roleTier: policy.roleTier,
      approvalStatus: policy.approvalStatus, isLocked: policy.isLocked, lockedReason: policy.lockedReason,
      fsAction, policy,
    });
  }

  return { items, policies, retiredDoublePrefixed, preservedUnderReview };
}

export function executeCanonicalSessionMigration(input: ExecuteCanonicalMigrationInput): LegacyMigrationExecutionResult {
  const fsAdapter = input.fsAdapter ?? DEFAULT_FS_ADAPTER;
  const dirEntries = input.dirEntries ?? (fsAdapter.existsSync(input.authRoot)
    ? fsAdapter.readdirSync(input.authRoot).filter((name) => fsAdapter.isDirectorySync(path.join(input.authRoot, name))) : []);
  const backupFiles = input.backupFiles ?? (input.backupsRoot && fsAdapter.existsSync(input.backupsRoot)
    ? fsAdapter.readdirSync(input.backupsRoot) : []);

  const plan = planCanonicalSessionMigration({ ...input, dirEntries, backupFiles });
  const movedDirs: string[] = [];
  const retiredDirs: string[] = [];
  const skippedDirs: string[] = [];

  if (input.dryRun) {
    for (const item of plan.items) {
      if (item.fsAction === 'SKIP_EXISTS' || item.fsAction === 'SKIP_UNDER_REVIEW') {
        skippedDirs.push(item.sourceDirName ?? item.targetDirName ?? '');
      }
    }
    return { dryRun: true, plan, movedDirs, retiredDirs, skippedDirs };
  }

  const ts = input.timestampMs ?? Date.now();
  for (const item of plan.items) {
    if (item.fsAction === 'MOVE_DIR' && item.sourceDirName && item.targetDirName) {
      const src = path.join(input.authRoot, item.sourceDirName);
      const dest = path.join(input.authRoot, item.targetDirName);
      if (fsAdapter.existsSync(src) && !fsAdapter.existsSync(dest)) {
        fsAdapter.mkdirSync(input.authRoot);
        fsAdapter.renameSync(src, dest);
        movedDirs.push(`${item.sourceDirName}->${item.targetDirName}`);
      } else { skippedDirs.push(item.targetDirName); }
    } else if (item.fsAction === 'RETIRE_DOUBLE_PREFIX' && item.sourceDirName) {
      const src = path.join(input.authRoot, item.sourceDirName);
      const retireRoot = path.join(input.authRoot, RETIRED_DOUBLE_PREFIX_DIR);
      if (fsAdapter.existsSync(src)) {
        fsAdapter.mkdirSync(retireRoot);
        fsAdapter.renameSync(src, path.join(retireRoot, `${item.sourceDirName}-${ts}`));
        retiredDirs.push(item.sourceDirName);
      }
    } else if (item.fsAction === 'SKIP_EXISTS' || item.fsAction === 'SKIP_UNDER_REVIEW') {
      skippedDirs.push(item.sourceDirName ?? item.targetDirName ?? '');
    }
  }

  return { dryRun: false, plan, movedDirs, retiredDirs, skippedDirs };
}
