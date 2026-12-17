/**
 * whatsappFleetControl.fp.ts — Pure validation, session ID normalization,
 * and masked response formatters for WhatsApp SIM Fleet control routes.
 * AEG-042 (<350 lines) | AEG-043-P (masked identifiers) | AEG-046 (OOP/FP)
 */

import fs from 'node:fs';
import path from 'node:path';
import { LINDA_SESSIONS_PATH } from '../config/env.js';
import { resolveSessionRoots } from '../services/whatsapp/sessionPaths.fp.js';
import { lindaMultiSimPool, normalizePhoneDigits } from '../services/whatsapp/LindaMultiSimPoolService.js';
import { loadPoolAccountsConfig } from '../services/whatsapp/lindaPoolAccountsConfig.js';
import { sessionVaultService } from '../services/whatsapp/recovery/sessionVault.service.js';
import {
  maskPhoneLast4,
  resolveEffectiveSimStatus,
  type FleetSimHealthEntry,
} from '../services/whatsapp/fleet/fleetTelemetryPayload.fp.js';
import { fleetProbationService } from '../services/whatsapp/fleet/fleetProbation.service.js';
import { computeNextGstWindowOpenMs, isWithinGstCurfew } from '../services/whatsapp/fleet/fleetPacingProbation.fp.js';
import { inspectSimVaultStatus, QUARANTINE_DIR_NAME } from '../services/whatsapp/sessionVaultIntegrity.fp.js';
import { deduplicateFleetSims } from '../services/whatsapp/fleet/fleetDeduplicator.fp.js';

export function resolveFleetSessionId(simId: string): string {
  const trimmed = simId.trim();
  const masterAcc = loadPoolAccountsConfig().find(
    (acc) => acc.sessionId === 'session-master' || normalizePhoneDigits(acc.phoneNumber) === '971505760056',
  );
  const masterDigits = normalizePhoneDigits(masterAcc?.phoneNumber ?? '971505760056');
  const canonicalMasterSessionId = `session-${masterDigits}`;

  if (trimmed === 'session-master' || trimmed === 'master') {
    return canonicalMasterSessionId;
  }
  const digits = normalizePhoneDigits(trimmed);
  if (digits && (digits === masterDigits || (digits.length === 4 && masterDigits.endsWith(digits)))) {
    return canonicalMasterSessionId;
  }
  return trimmed.startsWith('session-') ? trimmed : `session-${digits}`;
}

export function buildCurrentFleetEntries(): FleetSimHealthEntry[] {
  const curfew = isWithinGstCurfew();
  const liveAccounts = lindaMultiSimPool.listPoolAccounts();
  const entries = loadPoolAccountsConfig().map((acc) => {
    const digits = normalizePhoneDigits(acc.phoneNumber);
    const vault = sessionVaultService.getVaultStatus(acc.sessionId || `session-${digits}`);
    const generationCount = [vault.hasGolden, vault.hasPrevious, vault.hasLatest].filter(Boolean).length;
    const inCooldown = lindaMultiSimPool.isSimInCooldown(acc.phoneNumber);
    const live = liveAccounts.find(
      (la) => normalizePhoneDigits(la.phoneNumber) === digits,
    );
    const masked = maskPhoneLast4(acc.phoneNumber);
    const baseStatus = !inCooldown && live?.isConnected ? 'READY' : 'DISCONNECTED';
    const status = resolveEffectiveSimStatus(acc.phoneNumber, baseStatus);
    const defaultMode = status === 'UNDER_REVIEW' ? 'UNDER_REVIEW' : 'STANDARD';
    const probState = fleetProbationService.getSimState(acc.phoneNumber, defaultMode);
    const isPrimaryMaster = digits === '971505760056' || acc.sessionId === 'session-master';
    return {
      simId: masked,
      maskedPhone: masked,
      phoneE164: `+${digits}`,
      ...(isPrimaryMaster ? { role: 'MASTER', tier: 'PRIMARY_MASTER' } : {}),
      status,
      cooldownUntil: inCooldown ? new Date(Date.now() + 5 * 60_000).toISOString() : null,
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
      vaultStatus: (() => {
        const inspected = inspectSimVaultStatus(
          resolveSessionRoots(path.resolve(LINDA_SESSIONS_PATH, '..')).backupRoot,
          path.resolve(LINDA_SESSIONS_PATH, '..', QUARANTINE_DIR_NAME),
          acc.sessionId || `session-${digits}`,
        );
        if (inspected.verifiedSnapshots > 0 || generationCount === 0) {
          return inspected;
        }
        const latestIso = vault.latest?.createdAt ?? vault.golden?.createdAt ?? null;
        return {
          verifiedSnapshots: generationCount,
          quarantinedCount: inspected.quarantinedCount,
          lastVerifiedAtMs: latestIso ? Date.parse(latestIso) : null,
        };
      })(),
      vault: {
        lastSnapshotAt: vault.latest?.createdAt ?? vault.golden?.createdAt ?? null,
        generationCount,
        checksumValid: Boolean(vault.latest?.sha256 || vault.golden?.sha256),
      },
    };
  });
  return deduplicateFleetSims(entries as any) as FleetSimHealthEntry[];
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
    if (!fs.existsSync(path.join(defaultDir, 'IndexedDB'))) issues.push('MISSING_INDEXED_DB');
    if (!fs.existsSync(path.join(defaultDir, 'Local Storage'))) issues.push('MISSING_LOCAL_STORAGE');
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
