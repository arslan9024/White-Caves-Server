/**
 * fleetCanonicalMigration.fp.ts — Idempotent planner & injectable FS runner
 * for migrating legacy `.wwebjs_auth/session-*` folders & pool configs to
 * canonical `sim-0..N` (`session-sim-<N>`) with strict `UNDER_REVIEW` isolation.
 * AEG-042 (<350 lines) | AEG-046 (Pure planner + injectable FS adapter)
 */

import fs from 'node:fs';
import path from 'node:path';
import {
  formatCanonicalSessionId, formatCanonicalSimId, hashMsisdnSha256,
  isDoublePrefixedSessionId, isReservedSovereignMasterDigits, isReservedUnderReviewDigits,
  maskMsisdnAeg043p, normalizeMsisdnDigits, parseCanonicalSimIndex,
} from './fleetCanonicalIndex.fp.js';
import {
  ALL_FALSE_NINA_FEATURES, ALL_TRUE_NINA_FEATURES, DEFAULT_FEATURES_BY_TIER,
  RETIRED_DOUBLE_PREFIX_DIR, SOVEREIGN_MASTER_DIGITS, SOVEREIGN_MASTER_DISPLAY_NAME,
  SOVEREIGN_MASTER_LOCKED_REASON, SOVEREIGN_MASTER_SIM_INDEX, UNDER_REVIEW_LOCKED_REASON,
} from './fleetRoles.constants.js';
import type {
  FleetSimPolicyRecord, LegacyMigrationAccountInput, LegacyMigrationExecutionResult,
  LegacyMigrationFsAdapter, LegacyMigrationPlan, LegacyMigrationPlanItem,
} from './fleetRoles.types.js';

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
  dedupKey: string;
  digits: string;
  sourceDirName: string | null;
  displayName: string;
  isMaster: boolean;
  isUnderReview: boolean;
  existingSimIndex: number | null;
}

const DEFAULT_FS_ADAPTER: LegacyMigrationFsAdapter = {
  existsSync: (p) => fs.existsSync(p),
  readdirSync: (p) => fs.readdirSync(p),
  isDirectorySync: (p) => fs.statSync(p).isDirectory(),
  mkdirSync: (p) => { fs.mkdirSync(p, { recursive: true }); },
  renameSync: (s, d) => { fs.renameSync(s, d); },
};

const MASTER_ID_ALIASES = new Set(['session-master', 'master', 'sim-01-master', 'sim-0', 'session-sim-0']);
const isMasterAlias = (raw: string): boolean =>
  MASTER_ID_ALIASES.has(raw.trim().toLowerCase()) || isReservedSovereignMasterDigits(raw);

function extractDirDigits(dirName: string): string {
  if (!dirName.startsWith('session-')) return '';
  const body = dirName.slice('session-'.length);
  return /^\d{7,15}$/.test(body) ? body : '';
}

function parseBackupSimIndex(fileName: string): number | null {
  const m = fileName.match(/^sim-(0|[1-9]\d*)\.tar\.gz$/);
  return m ? Number(m[1]) : null;
}

function collectCandidates(input: PlanCanonicalMigrationInput): {
  candidates: CandidateIdentity[];
  retiredDoublePrefixed: string[];
} {
  const retiredDoublePrefixed: string[] = [];
  const byKey = new Map<string, CandidateIdentity>();
  const existingDirs = new Set(input.dirEntries ?? []);
  const policyByIdx = new Map<number, FleetSimPolicyRecord>();
  const policyByHash = new Map<string, FleetSimPolicyRecord>();
  for (const p of input.existingPolicies ?? []) {
    policyByIdx.set(p.simIndex, p);
    policyByHash.set(p.msisdnHash, p);
  }

  const upsert = (c: CandidateIdentity): void => {
    const prev = byKey.get(c.dedupKey);
    if (!prev) {
      byKey.set(c.dedupKey, c);
      return;
    }
    byKey.set(c.dedupKey, {
      ...prev,
      digits: prev.digits || c.digits,
      sourceDirName: prev.sourceDirName ?? c.sourceDirName,
      displayName: prev.displayName || c.displayName,
      isMaster: prev.isMaster || c.isMaster,
      isUnderReview: prev.isUnderReview || c.isUnderReview,
      existingSimIndex: prev.existingSimIndex ?? c.existingSimIndex,
    });
  };

  for (const acc of input.legacyAccounts ?? []) {
    const rawDigits = normalizeMsisdnDigits(acc.phoneNumber ?? acc.sessionId ?? '');
    const isMaster =
      acc.simTier === 'PRIMARY_MASTER_CLOSER' || acc.role === 'master' ||
      isMasterAlias(acc.id ?? '') || isMasterAlias(acc.sessionId ?? '') || isReservedSovereignMasterDigits(rawDigits);
    const digits = isMaster && !rawDigits ? SOVEREIGN_MASTER_DIGITS : rawDigits;
    const isUnderReview =
      Boolean(acc.underReview) || acc.status?.toUpperCase() === 'UNDER_REVIEW' || isReservedUnderReviewDigits(digits);
    const matchedPolicy = digits ? policyByHash.get(hashMsisdnSha256(digits)) : undefined;
    const policyDir = matchedPolicy && existingDirs.has(matchedPolicy.sessionId) ? matchedPolicy.sessionId : null;
    const candidateDir =
      acc.sessionId && existingDirs.has(acc.sessionId) ? acc.sessionId
        : digits && existingDirs.has(`session-${digits}`) ? `session-${digits}`
          : isMaster && existingDirs.has('session-master') ? 'session-master'
            : isMaster && existingDirs.has('session-sim-0') ? 'session-sim-0' : policyDir;
    const dedupKey = isMaster ? `digits:${SOVEREIGN_MASTER_DIGITS}`
      : matchedPolicy ? `sim:${matchedPolicy.simIndex}`
        : digits ? `digits:${digits}` : `id:${acc.id ?? 'unknown'}`;
    upsert({
      dedupKey, digits, sourceDirName: candidateDir,
      displayName: acc.displayName?.trim() || (isMaster ? SOVEREIGN_MASTER_DISPLAY_NAME : `WhatsApp SIM ${maskMsisdnAeg043p(digits)}`),
      isMaster, isUnderReview,
      existingSimIndex: isMaster ? SOVEREIGN_MASTER_SIM_INDEX : (matchedPolicy?.simIndex ?? parseCanonicalSimIndex(acc.id)),
    });
  }

  for (const dirName of input.dirEntries ?? []) {
    if (isDoublePrefixedSessionId(dirName)) {
      retiredDoublePrefixed.push(dirName);
      continue;
    }
    if (!dirName.startsWith('session-')) continue;
    const canonicalIdx = parseCanonicalSimIndex(dirName);
    const dirDigits = extractDirDigits(dirName);
    const isMaster = isMasterAlias(dirName) || canonicalIdx === SOVEREIGN_MASTER_SIM_INDEX;
    const digits = isMaster && !dirDigits ? SOVEREIGN_MASTER_DIGITS : dirDigits;
    const matchedPolicy = canonicalIdx !== null ? policyByIdx.get(canonicalIdx) : undefined;
    const dedupKey = isMaster ? `digits:${SOVEREIGN_MASTER_DIGITS}`
      : canonicalIdx !== null ? `sim:${canonicalIdx}`
        : digits ? `digits:${digits}` : `dir:${dirName}`;
    upsert({
      dedupKey, digits, sourceDirName: dirName,
      displayName: matchedPolicy?.displayName ?? (isMaster ? SOVEREIGN_MASTER_DISPLAY_NAME : `WhatsApp SIM ${maskMsisdnAeg043p(digits || dirName)}`),
      isMaster,
      isUnderReview: isReservedUnderReviewDigits(digits) || matchedPolicy?.approvalStatus === 'UNDER_REVIEW',
      existingSimIndex: canonicalIdx ?? matchedPolicy?.simIndex ?? null,
    });
  }

  for (const fileName of input.backupFiles ?? []) {
    const bIdx = parseBackupSimIndex(fileName);
    if (bIdx === null || bIdx === SOVEREIGN_MASTER_SIM_INDEX) continue;
    const key = `sim:${bIdx}`;
    if (!byKey.has(key) && !policyByIdx.has(bIdx)) {
      upsert({
        dedupKey: key, digits: '', sourceDirName: null, displayName: `WhatsApp SIM sim-${bIdx}`,
        isMaster: false, isUnderReview: false, existingSimIndex: bIdx,
      });
    }
  }

  // Pair unlinked canonical sim-<N> entries (when existingPolicies was omitted) with unlinked legacyAccounts
  const list = Array.from(byKey.values());
  const unlinkedCanonical = list
    .filter((c) => !c.isMaster && !c.isUnderReview && c.existingSimIndex !== null && !c.digits && !policyByIdx.has(c.existingSimIndex))
    .sort((a, b) => (a.existingSimIndex ?? 0) - (b.existingSimIndex ?? 0));
  const unlinkedAccounts = list.filter((c) => !c.isMaster && !c.isUnderReview && c.sourceDirName === null && c.existingSimIndex === null && Boolean(c.digits));
  const absorbed = new Set<CandidateIdentity>();
  for (let i = 0; i < Math.min(unlinkedCanonical.length, unlinkedAccounts.length); i += 1) {
    unlinkedCanonical[i]!.digits = unlinkedAccounts[i]!.digits;
    unlinkedCanonical[i]!.displayName = unlinkedAccounts[i]!.displayName;
    absorbed.add(unlinkedAccounts[i]!);
  }
  return { candidates: list.filter((c) => !absorbed.has(c)), retiredDoublePrefixed };
}

function buildPolicy(
  c: CandidateIdentity, simIndex: number, simId: string, sessionId: string,
  msisdnHash: string, maskedMsisdn: string, existing: FleetSimPolicyRecord | undefined, nowIso: string,
): FleetSimPolicyRecord {
  const base = {
    simIndex, simId, sessionId, msisdnHash,
    maskedMsisdn: c.isMaster ? maskMsisdnAeg043p(SOVEREIGN_MASTER_DIGITS) : maskedMsisdn,
    displayName: c.isMaster ? c.displayName || SOVEREIGN_MASTER_DISPLAY_NAME : c.displayName,
    snapshotSha256: existing?.snapshotSha256 ?? null, snapshotUpdatedAt: existing?.snapshotUpdatedAt ?? null, updatedAt: nowIso,
  };
  if (c.isMaster) {
    return {
      ...base, simIndex: SOVEREIGN_MASTER_SIM_INDEX, roleTier: 'SOVEREIGN_MASTER', approvalStatus: 'APPROVED',
      features: { ...ALL_TRUE_NINA_FEATURES }, isLocked: true, lockedReason: SOVEREIGN_MASTER_LOCKED_REASON,
      approvedByUserId: existing?.approvedByUserId ?? 'SYSTEM_BOOTSTRAP', approvedAt: existing?.approvedAt ?? nowIso,
    };
  }
  if (c.isUnderReview) {
    return {
      ...base, roleTier: existing?.roleTier ?? 'HUNTER', approvalStatus: 'UNDER_REVIEW',
      features: { ...ALL_FALSE_NINA_FEATURES }, isLocked: true, lockedReason: UNDER_REVIEW_LOCKED_REASON,
      approvedByUserId: null, approvedAt: null,
    };
  }
  if (existing) return { ...existing, simIndex, simId, sessionId, updatedAt: nowIso };
  return {
    ...base, roleTier: 'HUNTER', approvalStatus: 'PENDING', features: { ...DEFAULT_FEATURES_BY_TIER.HUNTER },
    isLocked: false, lockedReason: null, approvedByUserId: null, approvedAt: null,
  };
}

export function planCanonicalSessionMigration(input: PlanCanonicalMigrationInput): LegacyMigrationPlan {
  const nowIso = input.nowIso ?? new Date(Date.now()).toISOString();
  const existingDirs = new Set(input.dirEntries ?? []);
  const existingByHash = new Map<string, FleetSimPolicyRecord>();
  const existingByIdx = new Map<number, FleetSimPolicyRecord>();
  const usedIndices = new Set<number>([SOVEREIGN_MASTER_SIM_INDEX]);

  for (const p of input.existingPolicies ?? []) {
    existingByHash.set(p.msisdnHash, p);
    existingByIdx.set(p.simIndex, p);
    usedIndices.add(p.simIndex);
  }

  const { candidates, retiredDoublePrefixed } = collectCandidates(input);
  const items: LegacyMigrationPlanItem[] = [];
  const policies: FleetSimPolicyRecord[] = [];
  const preservedUnderReview: string[] = [];
  const emittedIndices = new Set<number>();

  for (const badDir of retiredDoublePrefixed) {
    if (isReservedUnderReviewDigits(normalizeMsisdnDigits(badDir))) {
      preservedUnderReview.push(badDir);
      continue;
    }
    items.push({
      simIndex: null, simId: null, sessionId: null, sourceDirName: badDir, targetDirName: null,
      msisdnHash: null, maskedMsisdn: maskMsisdnAeg043p(badDir), displayName: badDir,
      roleTier: null, approvalStatus: null, isLocked: false, lockedReason: null,
      fsAction: 'RETIRE_DOUBLE_PREFIX', policy: null,
    });
  }

  let nextIdx = 1;
  const alloc = (): number => {
    while (usedIndices.has(nextIdx)) nextIdx += 1;
    usedIndices.add(nextIdx);
    return nextIdx++;
  };

  const ordered = [...candidates].sort((a, b) => {
    if (a.isMaster !== b.isMaster) return a.isMaster ? -1 : 1;
    if (a.existingSimIndex !== null && b.existingSimIndex !== null) return a.existingSimIndex - b.existingSimIndex;
    if (a.existingSimIndex !== null) return -1;
    if (b.existingSimIndex !== null) return 1;
    return a.dedupKey.localeCompare(b.dedupKey);
  });

  for (const c of ordered) {
    const digits = c.isMaster ? SOVEREIGN_MASTER_DIGITS : c.digits;
    const rawHash = hashMsisdnSha256(digits || c.dedupKey);
    const existing = existingByHash.get(rawHash) ?? (c.existingSimIndex !== null ? existingByIdx.get(c.existingSimIndex) : undefined);
    const simIndex = c.isMaster
      ? SOVEREIGN_MASTER_SIM_INDEX
      : existing ? existing.simIndex
        : c.existingSimIndex !== null && !usedIndices.has(c.existingSimIndex)
          ? (usedIndices.add(c.existingSimIndex), c.existingSimIndex)
          : alloc();

    if (emittedIndices.has(simIndex)) continue;
    emittedIndices.add(simIndex);

    const simId = formatCanonicalSimId(simIndex);
    const sessionId = formatCanonicalSessionId(simIndex);
    const msisdnHash = existing?.msisdnHash ?? rawHash;
    const maskedMsisdn = existing?.maskedMsisdn ?? maskMsisdnAeg043p(digits || simId);
    const policy = buildPolicy(c, simIndex, simId, sessionId, msisdnHash, maskedMsisdn, existing, nowIso);
    policies.push(policy);

    const isUnderReview = c.isUnderReview || policy.approvalStatus === 'UNDER_REVIEW';
    const fsAction: LegacyMigrationPlanItem['fsAction'] = isUnderReview
      ? (preservedUnderReview.push(c.sourceDirName ?? simId), 'SKIP_UNDER_REVIEW')
      : existingDirs.has(sessionId) || c.sourceDirName === sessionId ? 'SKIP_EXISTS'
        : c.sourceDirName && existingDirs.has(c.sourceDirName) ? 'MOVE_DIR' : 'NO_SOURCE_DIR';

    items.push({
      simIndex, simId, sessionId, sourceDirName: c.sourceDirName, targetDirName: sessionId,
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
      if (item.fsAction === 'SKIP_EXISTS' || item.fsAction === 'SKIP_UNDER_REVIEW') skippedDirs.push(item.sourceDirName ?? item.targetDirName ?? '');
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
      } else {
        skippedDirs.push(item.targetDirName);
      }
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
