/**
 * fleetViewModel.fp.ts — Pure server-side view-model builder for WhatsApp Fleet.
 * Centralizes sorting, badge/tone derivation, backup age formatting, cooldown math,
 * and primary-master extraction so the frontend remains 100% presentational.
 * AEG-042 (<350 lines) | AEG-043-P (masked display + canonical phoneDigits key) | AEG-046 (pure FP)
 */

import { isSovereignMasterPhone, normalizePhoneDigits } from './fleetCanonicalIndex.fp.js';
import { maskPhoneLast4, type FleetSimHealthEntry, type FleetSimStatus } from './fleetTelemetryPayload.fp.js';
import {
  resolveFleetDispatchStatus,
  type FleetDispatchMode,
} from './fleetDispatchMode.fp.js';
import { SimAccountStack } from './simAccountStack.class.js';
import type { SimAccountStackEntry, SimAccountStatus } from './simAccountStack.types.js';

export type FleetBadgeTone = 'emerald' | 'sky' | 'amber' | 'rose' | 'indigo' | 'slate';

export interface FleetSimViewModel extends FleetSimHealthEntry {
  role?: string;
  tier?: string;
  isPrimaryMaster: boolean;
  stackPosition: number;
  stackLabel: string;
  label: string;
  badge: string;
  tone: FleetBadgeTone;
  canRecover: boolean;
  canPair: boolean;
  backupAgeLabel: string;
  cooldownRemainingLabel: string | null;
  retryAfterSeconds: number | null;
  syncProgress: number | null;
  pairingCode?: string | null;
  dispatchMode: FleetDispatchMode;
  nextDispatchWindowIso: string;
  nextDispatchWindowLabel: string;
}

export interface FleetSummaryViewModel {
  total: number;
  ready: number;
  syncing: number;
  needsPairing: number;
  underReview: number;
  recovering: number;
  disconnected: number;
}

export interface FleetAvailableActions {
  canRecoverMaster: boolean;
  canReconnectAll: boolean;
  reviewGuardReason: string | null;
}

export interface FleetPairingState {
  masterNeedsPairing: boolean;
  masterPairingCode: string | null;
  activePairingPhoneDigits: string[];
}

export interface FleetViewModel {
  accountsByKey: Record<string, FleetSimViewModel>;
  masterKey: string | null;
  secondaryKeys: string[];
  masterAccount: FleetSimViewModel | null;
  secondarySims: FleetSimViewModel[];
  stackOrder: readonly SimAccountStackEntry[];
  summary: FleetSummaryViewModel;
  availableActions: FleetAvailableActions;
  pairingState: FleetPairingState;
}

export function isPrimaryMasterSim(entry: {
  phoneDigits: string;
  role?: string;
  tier?: string;
}): boolean {
  return (
    entry.role?.toUpperCase() === 'MASTER' ||
    entry.tier?.toUpperCase() === 'PRIMARY_MASTER' ||
    isSovereignMasterPhone(entry.phoneDigits)
  );
}

export function sortFleetSimsMasterFirst<T extends { phoneDigits: string; role?: string; tier?: string }>(
  entries: readonly T[],
): T[] {
  return [...entries].sort((a, b) => {
    const aMaster = isPrimaryMasterSim(a) ? 0 : 1;
    const bMaster = isPrimaryMasterSim(b) ? 0 : 1;
    if (aMaster !== bMaster) return aMaster - bMaster;
    return a.phoneDigits.localeCompare(b.phoneDigits);
  });
}

export function deriveSimPresentation(status: FleetSimStatus | string): {
  label: string;
  badge: string;
  tone: FleetBadgeTone;
} {
  switch (status) {
    case 'READY':
      return { label: 'Online & Ready', badge: 'READY', tone: 'emerald' };
    case 'SYNCING':
      return { label: 'Syncing Messages', badge: 'SYNCING', tone: 'sky' };
    case 'NEEDS_PAIRING':
      return { label: 'Needs 8-Digit Pairing', badge: 'NEEDS_PAIRING', tone: 'amber' };
    case 'UNDER_REVIEW':
      return { label: 'Under Review (Locked)', badge: 'UNDER_REVIEW', tone: 'rose' };
    case 'RECOVERING':
      return { label: 'Recovering Session', badge: 'RECOVERING', tone: 'indigo' };
    default:
      return { label: 'Disconnected', badge: 'DISCONNECTED', tone: 'slate' };
  }
}

export function formatBackupAgeLabel(lastSnapshotAt: string | null | undefined, nowMs: number): string {
  if (!lastSnapshotAt) return 'No snapshot';
  const ts = Date.parse(lastSnapshotAt);
  if (!Number.isFinite(ts)) return 'No snapshot';
  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  return `${diffDays}d ago`;
}

export function formatCooldownRemainingLabel(
  cooldownUntil: string | null | undefined,
  nowMs: number,
): string | null {
  if (!cooldownUntil) return null;
  const ts = Date.parse(cooldownUntil);
  if (!Number.isFinite(ts) || ts <= nowMs) return null;
  const remSec = Math.ceil((ts - nowMs) / 1000);
  if (remSec < 60) return `${remSec}s`;
  const remMin = Math.floor(remSec / 60);
  const sec = remSec % 60;
  return sec > 0 ? `${remMin}m ${sec}s` : `${remMin}m`;
}

export function computeRetryAfterSeconds(
  cooldownUntil: string | null | undefined,
  nowMs = Date.now(),
): number | null {
  if (!cooldownUntil) return null;
  const targetMs = Date.parse(cooldownUntil);
  if (!Number.isFinite(targetMs) || targetMs <= nowMs) return null;
  return Math.max(1, Math.ceil((targetMs - nowMs) / 1000));
}

export function buildFleetViewModel(
  entries: readonly (FleetSimHealthEntry & {
    role?: string;
    tier?: string;
    syncProgress?: number | null;
    pairingCode?: string | null;
  })[],
  nowMs = Date.now(),
): FleetViewModel {
  const sorted = sortFleetSimsMasterFirst(entries);
  const mapped: FleetSimViewModel[] = sorted.map((entry) => {
    const master = isPrimaryMasterSim(entry);
    const pres = deriveSimPresentation(entry.status);
    const isLocked = entry.status === 'UNDER_REVIEW';
    const dispatch = resolveFleetDispatchStatus(
      entry.status === 'READY',
      isLocked,
      new Date(nowMs),
    );
    const {
      phoneE164: _dropPhoneE164,
      phoneNumber: _dropPhoneNumber,
      phone: _dropPhone,
      msisdn: _dropMsisdn,
      ...safeEntry
    } = entry as FleetSimHealthEntry & {
      phoneE164?: unknown;
      phoneNumber?: unknown;
      phone?: unknown;
      msisdn?: unknown;
      role?: string;
      tier?: string;
      syncProgress?: number | null;
      pairingCode?: string | null;
    };
    const canonicalDigits =
      normalizePhoneDigits(safeEntry.phoneDigits) ??
      (safeEntry.phoneDigits.replace(/\D/g, '') || safeEntry.phoneDigits);
    const safeMaskedPhone = maskPhoneLast4(safeEntry.maskedPhone || canonicalDigits);
    return {
      ...safeEntry,
      phoneDigits: canonicalDigits,
      maskedPhone: safeMaskedPhone,
      isPrimaryMaster: master,
      stackPosition: 0,
      stackLabel: safeMaskedPhone,
      label: pres.label,
      badge: pres.badge,
      tone: pres.tone,
      canRecover: !isLocked && entry.status !== 'READY',
      canPair: !isLocked && (entry.status === 'NEEDS_PAIRING' || entry.status === 'DISCONNECTED'),
      backupAgeLabel: formatBackupAgeLabel(entry.vault?.lastSnapshotAt, nowMs),
      cooldownRemainingLabel: formatCooldownRemainingLabel(entry.cooldownUntil, nowMs),
      retryAfterSeconds: computeRetryAfterSeconds(entry.cooldownUntil, nowMs),
      syncProgress: typeof entry.syncProgress === 'number' ? entry.syncProgress : null,
      pairingCode: entry.pairingCode ?? null,
      dispatchMode: dispatch.mode,
      nextDispatchWindowIso: dispatch.nextDispatchWindowIso,
      nextDispatchWindowLabel: dispatch.nextDispatchWindowLabel,
    };
  });

  const accountStack = new SimAccountStack();
  for (const sim of mapped) {
    const statusStr = String(sim.status);
    const stackStatus: SimAccountStatus =
      sim.status === 'READY' || sim.status === 'UNDER_REVIEW'
        ? sim.status
        : statusStr === 'RATE_LIMITED'
          ? 'RATE_LIMITED'
          : sim.status === 'RECOVERING' || sim.status === 'SYNCING' || sim.status === 'AUTHENTICATING'
            ? 'AUTHENTICATING'
            : 'DISCONNECTED';
    accountStack.push({
      accountKey: sim.phoneDigits,
      maskedPhone: sim.maskedPhone,
      displayName: sim.label,
      roleTier: sim.isPrimaryMaster ? 'SOVEREIGN_MASTER' : 'HUNTER',
      status: stackStatus,
      isPinnedMaster: sim.isPrimaryMaster,
    });
  }

  const stackOrder = accountStack.toArray();
  const posByKey = new Map(stackOrder.map((s) => [s.accountKey, s.stackPosition]));
  const enriched = mapped.map((sim) => {
    const pos = posByKey.get(sim.phoneDigits) ?? 1;
    return {
      ...sim,
      stackPosition: pos,
      stackLabel: `#${pos} ${sim.maskedPhone}`,
    };
  });

  const masterAccount = enriched.find((s) => s.isPrimaryMaster) ?? null;
  const secondarySims = enriched.filter((s) => !s.isPrimaryMaster);

  const summary: FleetSummaryViewModel = {
    total: enriched.length,
    ready: enriched.filter((s) => s.status === 'READY').length,
    syncing: enriched.filter((s) => s.status === 'SYNCING').length,
    needsPairing: enriched.filter((s) => s.status === 'NEEDS_PAIRING').length,
    underReview: enriched.filter((s) => s.status === 'UNDER_REVIEW').length,
    recovering: enriched.filter((s) => s.status === 'RECOVERING').length,
    disconnected: enriched.filter((s) => s.status === 'DISCONNECTED').length,
  };

  const underReviewSims = enriched.filter((s) => s.status === 'UNDER_REVIEW');
  const reviewGuardReason =
    underReviewSims.length > 0
      ? `SIM ${underReviewSims.map((s) => s.maskedPhone).join(', ')} UNDER_REVIEW (locked)`
      : null;

  const availableActions: FleetAvailableActions = {
    canRecoverMaster: Boolean(masterAccount && masterAccount.status !== 'UNDER_REVIEW'),
    canReconnectAll: enriched.some((s) => s.canRecover),
    reviewGuardReason,
  };

  const pairingState: FleetPairingState = {
    masterNeedsPairing: masterAccount?.status === 'NEEDS_PAIRING',
    masterPairingCode: masterAccount?.pairingCode ?? null,
    activePairingPhoneDigits: enriched.filter((s) => s.status === 'NEEDS_PAIRING').map((s) => s.phoneDigits),
  };

  const accountsByKey: Record<string, FleetSimViewModel> = {};
  for (const sim of enriched) {
    const key = sim.phoneDigits;
    accountsByKey[key] = sim;
  }
  const masterKey = masterAccount ? masterAccount.phoneDigits : null;
  const secondaryKeys = secondarySims.map((s) => s.phoneDigits);

  return {
    accountsByKey,
    masterKey,
    secondaryKeys,
    masterAccount,
    secondarySims,
    stackOrder,
    summary,
    availableActions,
    pairingState,
  };
}
