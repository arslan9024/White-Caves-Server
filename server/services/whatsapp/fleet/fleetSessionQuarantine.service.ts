/**
 * fleetSessionQuarantine.service.ts — Dead token & mismatched snapshot quarantine service.
 * Moves expired `.wwebjs_auth/session-<simId>` into `.wwebjs_auth/.retired/<simId>-<ts>`,
 * quarantines `.tar.gz` + `.sha256` snapshots failing SHA-256 verification into `.quarantine/`,
 * strictly preserves `UNDER_REVIEW` SIMs read-only, and emits masked telemetry.
 * AEG-042 (<350 lines) | AEG-046 (OOP service) | AEG-043-P
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { resolveSimSessionDir } from './fleetChromiumHygiene.service.js';
import {
  formatCanonicalSimId,
  isReservedUnderReviewDigits,
  maskMsisdnAeg043p,
  parseCanonicalSimIndex,
  resolveCanonicalAuthDir,
} from './fleetCanonicalIndex.fp.js';
import {
  verifyAndRestoreCanonicalSimSnapshot,
  type VerifyRestoreCanonicalSnapshotResult,
} from './fleetCanonicalSnapshot.service.js';
import {
  CANONICAL_AUTH_ROOT_DIR,
  CANONICAL_BACKUPS_ROOT_DIR,
} from './fleetRoles.constants.js';
import { fleetRolePolicyService } from './fleetRolePolicy.service.js';
import { fleetTelemetryBroadcaster } from './fleetTelemetryBroadcaster.service.js';
import { isSimUnderReview } from './fleetTelemetryPayload.fp.js';
import { shouldQuarantineSession } from '../sessionPathCodec.fp.js';
import { sessionVaultService } from '../sessionVault.service.js';

export interface QuarantineResult {
  simId: string;
  quarantined: boolean;
  retiredPath: string | null;
  reason: string;
}

export interface FleetQuarantineNotifier {
  emitFleetUpdate(payload: { simId: string; status: 'NEEDS_PAIRING'; reason: string }): void;
}

export class FleetSessionQuarantineService {
  constructor(
    private readonly authRoot = path.resolve(process.cwd(), CANONICAL_AUTH_ROOT_DIR),
    private readonly notifier?: FleetQuarantineNotifier,
    private readonly backupsRoot = path.resolve(process.cwd(), CANONICAL_BACKUPS_ROOT_DIR),
  ) {}

  private isUnderReview(simIdentifier: string | number): boolean {
    const raw = String(simIdentifier ?? '').trim();
    return (
      isReservedUnderReviewDigits(raw) ||
      isSimUnderReview(raw) ||
      fleetRolePolicyService.isSimUnderReviewSync(simIdentifier)
    );
  }

  private resolveMaskedLabel(simIdentifier: string | number): string {
    const raw = String(simIdentifier ?? '').trim();
    const policy = fleetRolePolicyService.getPolicyBySimSync(simIdentifier);
    if (policy?.maskedMsisdn) return policy.maskedMsisdn;
    const idx = parseCanonicalSimIndex(raw);
    if (idx !== null) return formatCanonicalSimId(idx);
    return maskMsisdnAeg043p(raw);
  }

  private resolveSessionDir(simId: string): { canonicalKey: string; sessionDir: string } {
    const idx = parseCanonicalSimIndex(simId);
    if (idx !== null) {
      const canonicalKey = formatCanonicalSimId(idx);
      return {
        canonicalKey,
        sessionDir: resolveCanonicalAuthDir(this.authRoot, idx),
      };
    }
    const cleanKey = simId.startsWith('session-') ? simId.slice('session-'.length) : simId;
    return {
      canonicalKey: cleanKey,
      sessionDir: resolveSimSessionDir(this.authRoot, cleanKey),
    };
  }

  async quarantineExpiredSession(simId: string, reason: string): Promise<QuarantineResult> {
    const maskedId = this.resolveMaskedLabel(simId);
    if (this.isUnderReview(simId)) {
      return {
        simId: maskedId,
        quarantined: false,
        retiredPath: null,
        reason: 'UNDER_REVIEW_READ_ONLY',
      };
    }

    const cleanDigits = (simId ?? '').replace(/^session-/i, '').replace(/\D/g, '');
    if (cleanDigits.length >= 7) {
      const hasBackup = await sessionVaultService.hasValidBackup(cleanDigits);
      if (!shouldQuarantineSession(reason, hasBackup)) {
        const restored = await sessionVaultService.restoreFromVaultIfValid(cleanDigits);
        if (restored.restored) {
          return {
            simId: maskedId,
            quarantined: false,
            retiredPath: null,
            reason: 'RESTORED_FROM_VAULT',
          };
        }
      }
    }

    const { canonicalKey, sessionDir } = this.resolveSessionDir(simId);
    const retiredRoot = path.join(this.authRoot, '.retired');
    const retiredPath = path.join(retiredRoot, `${canonicalKey}-${Date.now()}`);

    try {
      await fs.access(sessionDir);
    } catch {
      this.notifier?.emitFleetUpdate({ simId: maskedId, status: 'NEEDS_PAIRING', reason });
      return { simId: maskedId, quarantined: false, retiredPath: null, reason };
    }

    await fs.mkdir(retiredRoot, { recursive: true });
    await fs.rename(sessionDir, retiredPath);
    this.notifier?.emitFleetUpdate({ simId: maskedId, status: 'NEEDS_PAIRING', reason });

    return { simId: maskedId, quarantined: true, retiredPath, reason };
  }

  verifyOrQuarantineCanonicalSnapshot(
    simIdentifier: string | number,
    nowMs = Date.now(),
  ): VerifyRestoreCanonicalSnapshotResult {
    const isUnderReview = this.isUnderReview(simIdentifier);
    const parsedIndex =
      parseCanonicalSimIndex(simIdentifier) ??
      fleetRolePolicyService.getPolicyBySimSync(simIdentifier)?.simIndex ??
      null;

    if (parsedIndex === null) {
      throw new Error(`Cannot resolve canonical simIndex for quarantine check: ${this.resolveMaskedLabel(simIdentifier)}`);
    }

    const result = verifyAndRestoreCanonicalSimSnapshot({
      simIndex: parsedIndex,
      authRoot: this.authRoot,
      backupsRoot: this.backupsRoot,
      isUnderReview,
      nowMs,
      onRecoveryEvent: (ev) => {
        if (ev.tier === 'FAILED') {
          fleetTelemetryBroadcaster.emitSessionRecovery({
            simId: this.resolveMaskedLabel(simIdentifier),
            tier: 'FAILED',
            detail: ev.detail,
          });
        }
      },
    });

    if (result.status === 'QUARANTINED') {
      this.notifier?.emitFleetUpdate({
        simId: this.resolveMaskedLabel(simIdentifier),
        status: 'NEEDS_PAIRING',
        reason: result.reason ?? 'SHA256_MISMATCH_QUARANTINED',
      });
    }

    return result;
  }
}
