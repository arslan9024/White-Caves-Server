/**
 * fleetSimCrud.service.ts — Stateful OOP service for WhatsApp Fleet SIM CRUD,
 * safe number-change teardown (aborting stuck PAIRING, disconnecting client,
 * purging stale auth/lockfiles), and live Socket.io fleet broadcasts.
 * AEG-042 (<350 lines) | AEG-046 (Hybrid OOP/FP)
 */

import fs from 'node:fs';
import path from 'node:path';
import { LINDA_SESSIONS_PATH } from '../../../config/env.js';
import {
  isPrimaryMasterAccount,
  loadPoolAccountsConfig,
  normalizePhoneDigits,
  savePoolAccountsConfig,
  type PoolAccountConfig,
} from '../lindaPoolAccountsConfig.js';
import { lindaMultiSimPool } from '../LindaMultiSimPoolService.js';
import { fleetTelemetryBroadcaster } from './fleetTelemetryBroadcaster.service.js';
import {
  maskPhoneLast4,
  resolveEffectiveSimStatus,
  type FleetSimHealthEntry,
} from './fleetTelemetryPayload.fp.js';
import {
  findDuplicateFleetSim,
  generateNextSimId,
  isValidFleetRole,
  isValidPacingProfile,
  normalizeAndValidateE164,
  resolveHourlyLimit,
  resolvePoolRole,
  resolveSimTier,
  type FleetSimInput,
  type FleetSimRole,
  type FleetSimUpdateInput,
} from './fleetSimCrud.fp.js';

export interface FleetCrudResult<T = PoolAccountConfig> {
  ok: boolean;
  statusCode: number;
  data?: T;
  teardownPerformed?: boolean;
  error?: string;
  code?: string;
}

class FleetSimCrudService {
  private purgeSessionArtifacts(sessionId: string): void {
    const sessionDir = path.resolve(LINDA_SESSIONS_PATH, sessionId);
    if (!fs.existsSync(sessionDir)) return;

    const lockFiles = ['SingletonLock', 'SingletonSocket', 'SingletonCookie'];
    for (const lockFile of lockFiles) {
      const lockPath = path.join(sessionDir, lockFile);
      if (fs.existsSync(lockPath)) {
        try {
          fs.rmSync(lockPath, { force: true });
        } catch {
          // best-effort lock cleanup
        }
      }
    }

    try {
      fs.rmSync(sessionDir, { recursive: true, force: true });
    } catch {
      // best-effort auth directory purge
    }
  }

  private async teardownOldSession(account: PoolAccountConfig): Promise<void> {
    lindaMultiSimPool.clearSimErrorCooldown(account.phoneNumber);
    const engine = lindaMultiSimPool.getEngineForAccount(account) as unknown as {
      destroy?: () => Promise<void>;
    } | null;
    if (engine && typeof engine.destroy === 'function') {
      try {
        await engine.destroy();
      } catch {
        // best-effort client teardown
      }
    }
    this.purgeSessionArtifacts(account.sessionId);
  }

  public broadcastFleetSnapshot(accounts: PoolAccountConfig[]): void {
    const entries: FleetSimHealthEntry[] = accounts.map((acc) => {
      const inCooldown = lindaMultiSimPool.isSimInCooldown(acc.phoneNumber);
      return {
        simId: maskPhoneLast4(acc.phoneNumber),
        maskedPhone: maskPhoneLast4(acc.phoneNumber),
        status: resolveEffectiveSimStatus(acc.phoneNumber, inCooldown ? 'DISCONNECTED' : 'READY'),
        cooldownUntil: inCooldown ? new Date(Date.now() + 5 * 60_000).toISOString() : null,
        dailyOutboundCount: 0,
        consecutiveErrors: 0,
        healthScore: inCooldown ? 70 : 100,
        vault: {
          lastSnapshotAt: null,
          generationCount: 0,
          checksumValid: false,
        },
      };
    });
    fleetTelemetryBroadcaster.emitFleetHealth(entries, true);
  }

  public addSim(input: FleetSimInput): FleetCrudResult {
    const phoneCheck = normalizeAndValidateE164(input.phoneNumber);
    if (!phoneCheck.valid) {
      return { ok: false, statusCode: 400, error: phoneCheck.error, code: 'INVALID_E164' };
    }

    if (input.role !== undefined && !isValidFleetRole(input.role)) {
      return { ok: false, statusCode: 400, error: 'Invalid role', code: 'INVALID_ROLE' };
    }

    if (input.pacingProfile !== undefined && !isValidPacingProfile(input.pacingProfile)) {
      return {
        ok: false,
        statusCode: 400,
        error: 'Invalid pacingProfile',
        code: 'INVALID_PACING_PROFILE',
      };
    }

    const accounts = loadPoolAccountsConfig();
    const duplicate = findDuplicateFleetSim(accounts, phoneCheck.digits);
    if (duplicate) {
      return {
        ok: false,
        statusCode: 409,
        error: `Phone number ${phoneCheck.e164} is already assigned to ${duplicate.displayName} (${duplicate.id}).`,
        code: 'DUPLICATE_PHONE_NUMBER',
      };
    }

    const role: FleetSimRole = input.role ?? 'hunter';
    const newSim: PoolAccountConfig = {
      id: generateNextSimId(accounts, role),
      phoneNumber: phoneCheck.e164,
      sessionId: `session-${phoneCheck.digits}`,
      displayName: String(input.label ?? '').trim() || `Hunter SIM (${maskPhoneLast4(phoneCheck.e164)})`,
      role: resolvePoolRole(role),
      simTier: resolveSimTier(role, input.pacingProfile),
      hourlyLimit: resolveHourlyLimit(role, input.pacingProfile),
    };

    const updated = [...accounts, newSim];
    savePoolAccountsConfig(updated);
    this.broadcastFleetSnapshot(updated);

    return { ok: true, statusCode: 201, data: newSim };
  }

  public async updateSim(simId: string, input: FleetSimUpdateInput): Promise<FleetCrudResult> {
    const accounts = loadPoolAccountsConfig();
    const targetDigits = normalizePhoneDigits(simId);
    const index = accounts.findIndex(
      (a) =>
        a.id === simId ||
        (targetDigits.length >= 4 && normalizePhoneDigits(a.phoneNumber).endsWith(targetDigits))
    );

    if (index === -1) {
      return { ok: false, statusCode: 404, error: `SIM ${simId} not found`, code: 'SIM_NOT_FOUND' };
    }

    const existing = accounts[index];
    const isMaster = isPrimaryMasterAccount(existing);
    if (isMaster && input.role && input.role !== 'master' && !input.confirmPrimaryMasterChange) {
      return {
        ok: false,
        statusCode: 403,
        error:
          'Primary Master (+971505760056) cannot be downgraded without confirmPrimaryMasterChange=true.',
        code: 'PRIMARY_MASTER_PROTECTED',
      };
    }

    let nextPhone = existing.phoneNumber;
    let nextSessionId = existing.sessionId;
    let teardownPerformed = false;

    if (input.phoneNumber !== undefined) {
      const phoneCheck = normalizeAndValidateE164(input.phoneNumber);
      if (!phoneCheck.valid) {
        return { ok: false, statusCode: 400, error: phoneCheck.error, code: 'INVALID_E164' };
      }

      const duplicate = findDuplicateFleetSim(accounts, phoneCheck.digits, existing.id);
      if (duplicate) {
        return {
          ok: false,
          statusCode: 409,
          error: `Phone number ${phoneCheck.e164} is already assigned to ${duplicate.displayName} (${duplicate.id}).`,
          code: 'DUPLICATE_PHONE_NUMBER',
        };
      }

      if (normalizePhoneDigits(existing.phoneNumber) !== phoneCheck.digits) {
        await this.teardownOldSession(existing);
        nextPhone = phoneCheck.e164;
        nextSessionId = `session-${phoneCheck.digits}`;
        teardownPerformed = true;
      }
    }

    const nextRole = input.role ? resolvePoolRole(input.role) : existing.role;
    const updatedSim: PoolAccountConfig = {
      ...existing,
      phoneNumber: nextPhone,
      sessionId: nextSessionId,
      displayName:
        input.label !== undefined && input.label.trim() ? input.label.trim() : existing.displayName,
      role: nextRole,
      simTier:
        input.role || input.pacingProfile
          ? resolveSimTier(input.role, input.pacingProfile)
          : existing.simTier,
      hourlyLimit:
        input.role || input.pacingProfile
          ? resolveHourlyLimit(input.role, input.pacingProfile)
          : existing.hourlyLimit,
    };

    const nextAccounts = [...accounts];
    nextAccounts[index] = updatedSim;
    savePoolAccountsConfig(nextAccounts);
    this.broadcastFleetSnapshot(nextAccounts);

    return { ok: true, statusCode: 200, data: updatedSim, teardownPerformed };
  }
}

export const fleetSimCrudService = new FleetSimCrudService();
