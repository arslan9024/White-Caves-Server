/**
 * fleetTelemetryPayload.fp.ts — Pure FP helpers for AEG-043-P masked fleet telemetry.
 * AEG-042 (<350 lines) | AEG-046 (OOP/FP separation)
 */

import {
  buildFleetViewModel,
  type FleetAvailableActions,
  type FleetPairingState,
  type FleetSimViewModel,
  type FleetSummaryViewModel,
} from './fleetViewModel.fp.js';

export type FleetSimStatus =
  | 'READY'
  | 'SYNCING'
  | 'NEEDS_PAIRING'
  | 'RECOVERING'
  | 'INITIALIZING'
  | 'QR_READY'
  | 'AUTHENTICATING'
  | 'DISCONNECTED'
  | 'UNDER_REVIEW';

export type RecoveryTierEvent =
  | 'LOCK_CLEANUP'
  | 'VAULT_RESTORE_GEN1'
  | 'VAULT_RESTORE_GEN2'
  | 'VAULT_RESTORE_GEN3'
  | 'STAGGERED_REBOOT'
  | 'RECOVERED'
  | 'FAILED';

export interface VaultBackupSummary {
  lastSnapshotAt: string | null;
  generationCount: number;
  checksumValid: boolean;
}

export interface FleetSimHealthEntry {
  simId: string;
  maskedPhone: string;
  status: FleetSimStatus;
  cooldownUntil: string | null;
  dailyOutboundCount: number;
  consecutiveErrors: number;
  healthScore: number;
  curfewActive?: boolean;
  curfewWindowGst?: string;
  sentToday?: number;
  dailyLimit?: 40 | 20 | 0;
  pacingMode?: 'STANDARD' | 'PROBATION_2X_STRICT' | 'UNDER_REVIEW';
  consecutiveCleanSends?: number;
  recoveryThreshold?: 15;
  nextEligibleAtMs?: number;
  lastHeartbeatMs?: number | null;
  consecutiveTimeouts?: number;
  vaultStatus?: {
    verifiedSnapshots: number;
    quarantinedCount: number;
    lastVerifiedAtMs: number | null;
  };
  vault: VaultBackupSummary;
}

export interface FleetHealthSnapshot {
  timestamp: string;
  generation: number;
  sims: FleetSimHealthEntry[];
  masterAccount?: FleetSimViewModel | null;
  secondarySims?: FleetSimViewModel[];
  summary?: FleetSummaryViewModel;
  availableActions?: FleetAvailableActions;
  pairingState?: FleetPairingState;
}

export interface WhatsAppSessionRecoveryEvent {
  simId: string;
  maskedPhone: string;
  tier: RecoveryTierEvent;
  pairingGeneration: number;
  timestamp: string;
  detail?: string;
}

const UNDER_REVIEW_DIGITS_SUFFIX = '';

/**
 * Masks any phone number, JID, or session ID to `***XXXX` format (AEG-043-P).
 */
export function maskPhoneLast4(raw: string): string {
  const digits = String(raw ?? '').replace(/\D/g, '');
  if (digits.length < 4) return '***0000';
  return `***${digits.slice(-4)}`;
}

/**
 * Returns true if the SIM is locked under review.
 */
export function isSimUnderReview(simIdOrPhone: string): boolean {
  if (!UNDER_REVIEW_DIGITS_SUFFIX) return false;
  const digits = String(simIdOrPhone ?? '').replace(/\D/g, '');
  return digits.endsWith(UNDER_REVIEW_DIGITS_SUFFIX);
}

/**
 * Resolves effective SIM status, enforcing UNDER_REVIEW lock on `***6136`.
 */
export function resolveEffectiveSimStatus(
  simIdOrPhone: string,
  rawStatus: FleetSimStatus
): FleetSimStatus {
  if (isSimUnderReview(simIdOrPhone)) {
    return 'UNDER_REVIEW';
  }
  return rawStatus;
}

/**
 * Builds a pure, AEG-043-P masked `FleetHealthSnapshot`.
 */
export function buildFleetHealthSnapshot(
  entries: FleetSimHealthEntry[],
  generation: number,
  nowIso = new Date(Date.now()).toISOString()
): FleetHealthSnapshot {
  const sanitizedSims: FleetSimHealthEntry[] = entries.map((entry) => ({
    simId: maskPhoneLast4(entry.simId),
    maskedPhone: maskPhoneLast4(entry.maskedPhone || entry.simId),
    status: resolveEffectiveSimStatus(entry.simId, entry.status),
    cooldownUntil: entry.cooldownUntil ?? null,
    dailyOutboundCount: Math.max(0, entry.dailyOutboundCount),
    consecutiveErrors: Math.max(0, entry.consecutiveErrors),
    healthScore: Math.max(0, Math.min(100, entry.healthScore)),
    vault: {
      lastSnapshotAt: entry.vault.lastSnapshotAt ?? null,
      generationCount: Math.max(0, entry.vault.generationCount),
      checksumValid: Boolean(entry.vault.checksumValid),
    },
  }));

  const viewModel = buildFleetViewModel(sanitizedSims, Date.parse(nowIso) || Date.now());
  return {
    timestamp: nowIso,
    generation,
    sims: sanitizedSims,
    ...viewModel,
  };
}

/**
 * Builds a pure, AEG-043-P masked `WhatsAppSessionRecoveryEvent`.
 */
export function buildSessionRecoveryEvent(params: {
  simId: string;
  tier: RecoveryTierEvent;
  pairingGeneration: number;
  detail?: string;
  nowIso?: string;
}): WhatsAppSessionRecoveryEvent {
  return {
    simId: maskPhoneLast4(params.simId),
    maskedPhone: maskPhoneLast4(params.simId),
    tier: params.tier,
    pairingGeneration: params.pairingGeneration,
    timestamp: params.nowIso ?? new Date(Date.now()).toISOString(),
    ...(params.detail ? { detail: params.detail } : {}),
  };
}

/**
 * Pure monotonic generation guard: returns true only if `incomingGen > currentGen`.
 */
export function isNewerPairingGeneration(
  incomingGen: number,
  currentGen: number
): boolean {
  return Number.isFinite(incomingGen) && incomingGen > currentGen;
}
