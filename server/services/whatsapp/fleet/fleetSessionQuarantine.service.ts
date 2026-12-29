/**
 * fleetSessionQuarantine.service.ts — Dead token & mismatched snapshot quarantine service.
 * Moves expired `.wwebjs_auth/session-<phoneDigits>` into `.wwebjs_auth/.retired/<phoneDigits>-<ts>`,
 * quarantines `.tar.gz` + `.sha256` snapshots failing SHA-256 verification into `.quarantine/`,
 * strictly preserves `UNDER_REVIEW` SIMs read-only, and emits masked telemetry.
 * AEG-042 (<350 lines) | AEG-046 (OOP service) | AEG-043-P
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { resolveSimSessionDir } from './fleetChromiumHygiene.service.js';
import {
  assertCanonicalPhoneDigits,
  isReservedUnderReviewDigits,
  maskMsisdnAeg043p,
  normalizePhoneDigits,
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
  phoneDigits: string;
  maskedPhone: string;
  quarantined: boolean;
  retiredPath: string | null;
  reason: string;
}

export interface FleetQuarantineNotifier {
  emitFleetUpdate(payload: {
    phoneDigits: string;
    maskedPhone: string;
    status: 'NEEDS_PAIRING';
    reason: string;
  }): void;
}

export class FleetSessionQuarantineService {
  constructor(
    private readonly authRoot = path.resolve(process.cwd(), CANONICAL_AUTH_ROOT_DIR),
    private readonly notifier?: FleetQuarantineNotifier,
    private readonly backupsRoot = path.resolve(process.cwd(), CANONICAL_BACKUPS_ROOT_DIR),
  ) {}

  private isUnderReview(identifier: string): boolean {
    const raw = String(identifier ?? '').trim();
    return (
      isReservedUnderReviewDigits(raw) ||
      isSimUnderReview(raw) ||
      fleetRolePolicyService.isSimUnderReviewSync(raw)
    );
  }

  private resolveDigits(identifier: string): string {
    const policy = fleetRolePolicyService.getPolicyBySimSync(identifier);
    if (policy?.phoneDigits) return policy.phoneDigits;
    return normalizePhoneDigits(identifier) ?? String(identifier ?? '').replace(/^session-/i, '').trim();
  }

  private resolveSessionDir(phoneOrSession: string): { canonicalKey: string; sessionDir: string } {
    const digits = normalizePhoneDigits(phoneOrSession);
    if (digits) {
      return {
        canonicalKey: digits,
        sessionDir: resolveCanonicalAuthDir(this.authRoot, digits),
      };
    }
    const cleanKey = phoneOrSession.startsWith('session-')
      ? phoneOrSession.slice('session-'.length)
      : phoneOrSession;
    return {
      canonicalKey: cleanKey,
      sessionDir: resolveSimSessionDir(this.authRoot, cleanKey),
    };
  }

  async quarantineExpiredSession(identifier: string, reason: string): Promise<QuarantineResult> {
    const phoneDigits = this.resolveDigits(identifier);
    const maskedPhone = maskMsisdnAeg043p(phoneDigits);
    if (this.isUnderReview(identifier)) {
      return {
        phoneDigits,
        maskedPhone,
        quarantined: false,
        retiredPath: null,
        reason: 'UNDER_REVIEW_READ_ONLY',
      };
    }

    const cleanDigits = normalizePhoneDigits(phoneDigits) ?? '';
    if (cleanDigits.length >= 7) {
      const hasBackup = await sessionVaultService.hasValidBackup(cleanDigits);
      if (!shouldQuarantineSession(reason, hasBackup)) {
        const restored = await sessionVaultService.restoreFromVaultIfValid(cleanDigits);
        if (restored.restored) {
          return {
            phoneDigits: cleanDigits,
            maskedPhone,
            quarantined: false,
            retiredPath: null,
            reason: 'RESTORED_FROM_VAULT',
          };
        }
      }
    }

    const { canonicalKey, sessionDir } = this.resolveSessionDir(phoneDigits);
    const retiredRoot = path.join(this.authRoot, '.retired');
    const retiredPath = path.join(retiredRoot, `${canonicalKey}-${Date.now()}`);

    try {
      await fs.access(sessionDir);
    } catch {
      this.notifier?.emitFleetUpdate({ phoneDigits, maskedPhone, status: 'NEEDS_PAIRING', reason });
      return { phoneDigits, maskedPhone, quarantined: false, retiredPath: null, reason };
    }

    await fs.mkdir(retiredRoot, { recursive: true });
    await fs.rename(sessionDir, retiredPath);
    this.notifier?.emitFleetUpdate({ phoneDigits, maskedPhone, status: 'NEEDS_PAIRING', reason });

    return { phoneDigits, maskedPhone, quarantined: true, retiredPath, reason };
  }

  verifyOrQuarantineCanonicalSnapshot(
    identifier: string,
    nowMs = Date.now(),
  ): VerifyRestoreCanonicalSnapshotResult {
    const isUnderReview = this.isUnderReview(identifier);
    const resolvedDigits =
      normalizePhoneDigits(identifier) ??
      fleetRolePolicyService.getPolicyBySimSync(identifier)?.phoneDigits ??
      null;
    const phoneDigits = resolvedDigits
      ? assertCanonicalPhoneDigits(resolvedDigits)
      : assertCanonicalPhoneDigits(identifier);
    const maskedPhone = maskMsisdnAeg043p(phoneDigits);

    const result = verifyAndRestoreCanonicalSimSnapshot({
      phoneDigits,
      authRoot: this.authRoot,
      backupsRoot: this.backupsRoot,
      isUnderReview,
      nowMs,
      onRecoveryEvent: (ev) => {
        if (ev.tier === 'FAILED') {
          fleetTelemetryBroadcaster.emitSessionRecovery({
            phoneDigits,
            tier: 'FAILED',
            detail: ev.detail,
          });
        }
      },
    });

    if (result.status === 'QUARANTINED') {
      this.notifier?.emitFleetUpdate({
        phoneDigits,
        maskedPhone,
        status: 'NEEDS_PAIRING',
        reason: result.reason ?? 'SHA256_MISMATCH_QUARANTINED',
      });
    }

    return result;
  }
}
