/**
 * fleetSimCrud.service.ts — Stateful OOP service for WhatsApp Fleet SIM CRUD,
 * canonical sim-0..N allocation, UNDER_REVIEW & sim-0 locks, safe teardown,
 * and live Socket.io fleet broadcasts.
 * AEG-042 (<350 lines) | AEG-046 (Hybrid OOP/FP) | AEG-043-P
 */

import fs from 'node:fs';
import path from 'node:path';
import { LINDA_SESSIONS_PATH } from '../../../config/env.js';
import {
  isPrimaryMasterAccount,
  loadPoolAccountsConfig,
  normalizePhoneDigits,
  removePoolAccountBySim,
  savePoolAccountsConfig,
  type PoolAccountConfig,
} from '../lindaPoolAccountsConfig.js';
import { lindaMultiSimPool } from '../LindaMultiSimPoolService.js';
import { cleanStaleChromiumLocks } from '../fleetLockHygiene.fp.js';
import {
  formatCanonicalSessionId,
  formatCanonicalSimId,
  isReservedSovereignMasterDigits,
  isReservedUnderReviewDigits,
  maskMsisdnAeg043p,
  parseCanonicalSimIndex,
  resolveCanonicalAuthDir,
} from './fleetCanonicalIndex.fp.js';
import { archiveCanonicalSnapshotToRetired } from './fleetCanonicalSnapshot.fp.js';
import { fleetRolePolicyService } from './fleetRolePolicy.service.js';
import {
  CANONICAL_AUTH_ROOT_DIR,
  CANONICAL_BACKUPS_ROOT_DIR,
  MASTER_ALIASES_LOWER,
  SOVEREIGN_MASTER_SIM_INDEX,
} from './fleetRoles.constants.js';
import { fleetTelemetryBroadcaster } from './fleetTelemetryBroadcaster.service.js';
import {
  isSimUnderReview,
  maskPhoneLast4,
  resolveEffectiveSimStatus,
  type FleetSimHealthEntry,
} from './fleetTelemetryPayload.fp.js';
import {
  findDuplicateFleetSim,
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

export interface FleetCrudPathOptions {
  authRoot?: string;
  backupsRoot?: string;
  configPath?: string;
}

class FleetSimCrudService {
  private getAuthRoot(opts?: FleetCrudPathOptions): string {
    return path.resolve(opts?.authRoot ?? process.env.WWEBJS_AUTH_ROOT ?? CANONICAL_AUTH_ROOT_DIR);
  }

  private getBackupsRoot(opts?: FleetCrudPathOptions): string {
    return path.resolve(
      opts?.backupsRoot ?? process.env.WWEBJS_BACKUPS_ROOT ?? CANONICAL_BACKUPS_ROOT_DIR,
    );
  }

  private purgeSessionDir(sessionDir: string): void {
    if (!fs.existsSync(sessionDir)) return;
    cleanStaleChromiumLocks(path.dirname(sessionDir), path.basename(sessionDir).replace(/^session-/, ''));
    try {
      fs.rmSync(sessionDir, { recursive: true, force: true });
    } catch {
      // best-effort auth directory purge
    }
  }

  private async teardownOldSession(account: PoolAccountConfig, authRoot: string): Promise<void> {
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
    const simIndex = account.simIndex ?? parseCanonicalSimIndex(account.id);
    if (simIndex !== null) {
      this.purgeSessionDir(resolveCanonicalAuthDir(authRoot, simIndex));
    }
    this.purgeSessionDir(path.resolve(LINDA_SESSIONS_PATH, account.sessionId));
  }

  private allocateNextCanonicalSimIndex(accounts: readonly PoolAccountConfig[], extraUsed: readonly number[] = []): number {
    let maxIdx = 0;
    for (const acc of accounts) {
      const idx = acc.simIndex ?? parseCanonicalSimIndex(acc.id) ?? parseCanonicalSimIndex(acc.sessionId);
      if (idx !== null && idx > maxIdx) maxIdx = idx;
    }
    for (const idx of extraUsed) {
      if (Number.isInteger(idx) && idx > maxIdx) maxIdx = idx;
    }
    return Math.max(1, maxIdx + 1);
  }

  private isMasterIdentifier(simId: string, account?: PoolAccountConfig): boolean {
    const trimmed = simId.trim();
    const parsed = parseCanonicalSimIndex(trimmed);
    if (parsed === SOVEREIGN_MASTER_SIM_INDEX) return true;
    if (MASTER_ALIASES_LOWER.has(trimmed.toLowerCase())) return true;
    if (isReservedSovereignMasterDigits(trimmed)) return true;
    return Boolean(account && (isPrimaryMasterAccount(account) || account.simIndex === SOVEREIGN_MASTER_SIM_INDEX));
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
        vault: { lastSnapshotAt: null, generationCount: 0, checksumValid: false },
      };
    });
    fleetTelemetryBroadcaster.emitFleetHealth(entries, true);
  }

  private prepareAddSim(
    input: FleetSimInput,
    extraIndices: readonly number[],
    opts?: FleetCrudPathOptions,
  ): FleetCrudResult<{ simIndex: number; newSim: PoolAccountConfig; updated: PoolAccountConfig[]; digits: string }> {
    const phoneCheck = normalizeAndValidateE164(input.phoneNumber);
    if (!phoneCheck.valid) {
      return { ok: false, statusCode: 400, error: phoneCheck.error, code: 'INVALID_E164' };
    }
    if (isReservedUnderReviewDigits(phoneCheck.digits) || isSimUnderReview(phoneCheck.digits)) {
      return {
        ok: false,
        statusCode: 409,
        error: `SIM ${maskMsisdnAeg043p(phoneCheck.digits)} is UNDER_REVIEW and read-only.`,
        code: 'SIM_UNDER_REVIEW',
      };
    }
    if (input.role !== undefined && !isValidFleetRole(input.role)) {
      return { ok: false, statusCode: 400, error: 'Invalid role', code: 'INVALID_ROLE' };
    }
    if (input.pacingProfile !== undefined && !isValidPacingProfile(input.pacingProfile)) {
      return { ok: false, statusCode: 400, error: 'Invalid pacingProfile', code: 'INVALID_PACING_PROFILE' };
    }

    const accounts = loadPoolAccountsConfig(opts?.configPath);
    const duplicate = findDuplicateFleetSim(accounts, phoneCheck.digits);
    if (duplicate) {
      return {
        ok: false,
        statusCode: 409,
        error: `Phone number ${maskMsisdnAeg043p(phoneCheck.digits)} is already assigned to ${duplicate.displayName} (${duplicate.id}).`,
        code: 'DUPLICATE_PHONE_NUMBER',
      };
    }

    const simIndex = this.allocateNextCanonicalSimIndex(accounts, extraIndices);
    const simId = formatCanonicalSimId(simIndex);
    const sessionId = formatCanonicalSessionId(simIndex);
    const role: FleetSimRole = input.role === 'master' ? 'hunter' : (input.role ?? 'hunter');
    const newSim: PoolAccountConfig = {
      id: simId,
      simIndex,
      phoneNumber: phoneCheck.e164,
      sessionId,
      displayName: String(input.label ?? '').trim() || `Hunter SIM (${maskMsisdnAeg043p(phoneCheck.e164)})`,
      role: resolvePoolRole(role),
      simTier: resolveSimTier(role, input.pacingProfile),
      hourlyLimit: resolveHourlyLimit(role, input.pacingProfile),
    };

    const authRoot = this.getAuthRoot(opts);
    const sessionDir = resolveCanonicalAuthDir(authRoot, simIndex);
    fs.mkdirSync(sessionDir, { recursive: true });
    cleanStaleChromiumLocks(authRoot, simId);

    const updated = [...accounts, newSim];
    savePoolAccountsConfig(updated, opts?.configPath);
    lindaMultiSimPool.upsertPoolAccount(newSim);
    this.broadcastFleetSnapshot(updated);

    return { ok: true, statusCode: 201, data: { simIndex, newSim, updated, digits: phoneCheck.digits } };
  }

  public addSim(input: FleetSimInput, opts?: FleetCrudPathOptions): FleetCrudResult {
    const prep = this.prepareAddSim(input, [], opts);
    if (!prep.ok || !prep.data) {
      return { ok: false, statusCode: prep.statusCode, error: prep.error, code: prep.code };
    }
    const { simIndex, newSim, digits } = prep.data;
    void fleetRolePolicyService
      .registerPairedSim({ simIndex, rawPhone: digits, displayName: newSim.displayName })
      .catch(() => undefined);
    return { ok: true, statusCode: 201, data: newSim };
  }

  public async addSimAsync(input: FleetSimInput, opts?: FleetCrudPathOptions): Promise<FleetCrudResult> {
    const roles = await fleetRolePolicyService.listSimRoles();
    const prep = this.prepareAddSim(
      input,
      roles.map((r) => r.simIndex),
      opts,
    );
    if (!prep.ok || !prep.data) {
      return { ok: false, statusCode: prep.statusCode, error: prep.error, code: prep.code };
    }
    const { simIndex, newSim, digits } = prep.data;
    await fleetRolePolicyService.registerPairedSim({
      simIndex,
      rawPhone: digits,
      displayName: newSim.displayName,
    });
    return { ok: true, statusCode: 201, data: newSim };
  }

  public async updateSim(
    simId: string,
    input: FleetSimUpdateInput,
    opts?: FleetCrudPathOptions,
  ): Promise<FleetCrudResult> {
    const accounts = loadPoolAccountsConfig(opts?.configPath);
    const parsedIdx = parseCanonicalSimIndex(simId);
    const targetDigits = normalizePhoneDigits(simId);
    const index = accounts.findIndex(
      (a) =>
        a.id === simId ||
        a.sessionId === simId ||
        (parsedIdx !== null && (a.simIndex === parsedIdx || parseCanonicalSimIndex(a.id) === parsedIdx)) ||
        (targetDigits.length >= 4 && normalizePhoneDigits(a.phoneNumber).endsWith(targetDigits)),
    );

    if (index === -1) {
      return { ok: false, statusCode: 404, error: `SIM ${maskMsisdnAeg043p(simId)} not found`, code: 'SIM_NOT_FOUND' };
    }

    const existing = accounts[index];
    if (
      isReservedUnderReviewDigits(existing.phoneNumber) ||
      isSimUnderReview(existing.phoneNumber) ||
      (await fleetRolePolicyService.isSimUnderReview(existing.phoneNumber || existing.id))
    ) {
      return {
        ok: false,
        statusCode: 409,
        error: `SIM ${maskMsisdnAeg043p(existing.phoneNumber)} is UNDER_REVIEW and strictly read-only.`,
        code: 'SIM_UNDER_REVIEW',
      };
    }

    const isMaster = this.isMasterIdentifier(simId, existing);
    if (isMaster && ((input.role && input.role !== 'master') || input.phoneNumber !== undefined) && !input.confirmPrimaryMasterChange) {
      return {
        ok: false,
        statusCode: 403,
        error: 'sim-0 (SOVEREIGN_MASTER) cannot be downgraded or reassigned.',
        code: 'SOVEREIGN_MASTER_LOCKED',
      };
    }

    let nextPhone = existing.phoneNumber;
    let teardownPerformed = false;

    if (input.phoneNumber !== undefined) {
      const phoneCheck = normalizeAndValidateE164(input.phoneNumber);
      if (!phoneCheck.valid) {
        return { ok: false, statusCode: 400, error: phoneCheck.error, code: 'INVALID_E164' };
      }
      if (isReservedUnderReviewDigits(phoneCheck.digits)) {
        return { ok: false, statusCode: 409, error: 'SIM is UNDER_REVIEW and read-only.', code: 'SIM_UNDER_REVIEW' };
      }
      const duplicate = findDuplicateFleetSim(accounts, phoneCheck.digits, existing.id);
      if (duplicate) {
        return {
          ok: false,
          statusCode: 409,
          error: `Phone number ${maskMsisdnAeg043p(phoneCheck.digits)} is already assigned to ${duplicate.displayName} (${duplicate.id}).`,
          code: 'DUPLICATE_PHONE_NUMBER',
        };
      }
      if (normalizePhoneDigits(existing.phoneNumber) !== phoneCheck.digits) {
        await this.teardownOldSession(existing, this.getAuthRoot(opts));
        nextPhone = phoneCheck.e164;
        teardownPerformed = true;
      }
    }

    const nextRole = input.role ? resolvePoolRole(input.role) : existing.role;
    const updatedSim: PoolAccountConfig = {
      ...existing,
      phoneNumber: nextPhone,
      displayName: input.label !== undefined && input.label.trim() ? input.label.trim() : existing.displayName,
      role: nextRole,
      simTier: input.role || input.pacingProfile ? resolveSimTier(input.role, input.pacingProfile) : existing.simTier,
      hourlyLimit: input.role || input.pacingProfile ? resolveHourlyLimit(input.role, input.pacingProfile) : existing.hourlyLimit,
    };

    const nextAccounts = [...accounts];
    nextAccounts[index] = updatedSim;
    savePoolAccountsConfig(nextAccounts, opts?.configPath);
    lindaMultiSimPool.upsertPoolAccount(updatedSim);
    this.broadcastFleetSnapshot(nextAccounts);

    return { ok: true, statusCode: 200, data: updatedSim, teardownPerformed };
  }

  public async deleteSim(
    simId: string,
    opts?: FleetCrudPathOptions,
  ): Promise<FleetCrudResult<{ simIndex: number | null; simId: string; archived: boolean }>> {
    const trimmed = String(simId ?? '').trim();
    if (!trimmed) {
      return { ok: false, statusCode: 400, error: 'Invalid simId', code: 'INVALID_SIM_ID' };
    }

    const accounts = loadPoolAccountsConfig(opts?.configPath);
    const parsedIdx = parseCanonicalSimIndex(trimmed);
    const targetDigits = normalizePhoneDigits(trimmed);
    const matchedAccount = accounts.find(
      (a) =>
        a.id === trimmed ||
        a.sessionId === trimmed ||
        (parsedIdx !== null && (a.simIndex === parsedIdx || parseCanonicalSimIndex(a.id) === parsedIdx)) ||
        (targetDigits.length >= 4 && normalizePhoneDigits(a.phoneNumber).endsWith(targetDigits)),
    );
    const policy = await fleetRolePolicyService.getPolicyBySim(trimmed);

    if (this.isMasterIdentifier(trimmed, matchedAccount) || policy?.simIndex === SOVEREIGN_MASTER_SIM_INDEX) {
      return {
        ok: false,
        statusCode: 403,
        error: 'sim-0 (SOVEREIGN_MASTER) is permanently locked and cannot be deleted.',
        code: 'SOVEREIGN_MASTER_LOCKED',
      };
    }

    const underReview =
      isReservedUnderReviewDigits(trimmed) ||
      isSimUnderReview(trimmed) ||
      (matchedAccount ? isReservedUnderReviewDigits(matchedAccount.phoneNumber) || isSimUnderReview(matchedAccount.phoneNumber) : false) ||
      (await fleetRolePolicyService.isSimUnderReview(trimmed)) ||
      policy?.approvalStatus === 'UNDER_REVIEW';

    if (underReview) {
      return {
        ok: false,
        statusCode: 409,
        error: `SIM ${maskMsisdnAeg043p(trimmed)} is UNDER_REVIEW and strictly read-only.`,
        code: 'SIM_UNDER_REVIEW',
      };
    }

    const resolvedIdx = parsedIdx ?? policy?.simIndex ?? matchedAccount?.simIndex ?? null;
    if (!matchedAccount && !policy && resolvedIdx === null) {
      return { ok: false, statusCode: 404, error: `SIM ${maskMsisdnAeg043p(trimmed)} not found`, code: 'SIM_NOT_FOUND' };
    }

    const authRoot = this.getAuthRoot(opts);
    const backupsRoot = this.getBackupsRoot(opts);
    if (matchedAccount) {
      await this.teardownOldSession(matchedAccount, authRoot);
    } else if (resolvedIdx !== null) {
      this.purgeSessionDir(resolveCanonicalAuthDir(authRoot, resolvedIdx));
    }

    let archived = false;
    if (resolvedIdx !== null) {
      archived = archiveCanonicalSnapshotToRetired({
        simIndex: resolvedIdx,
        backupsRoot,
        isUnderReview: false,
      }).archived;
    }

    if (policy) {
      await fleetRolePolicyService.removeUnlockedSimPolicy(policy.simIndex);
    }
    const removalKey = resolvedIdx !== null ? formatCanonicalSimId(resolvedIdx) : trimmed;
    const remaining = removePoolAccountBySim(removalKey, { configPath: opts?.configPath });
    lindaMultiSimPool.removePoolAccount(removalKey);
    this.broadcastFleetSnapshot(remaining);

    return {
      ok: true,
      statusCode: 200,
      data: {
        simIndex: resolvedIdx,
        simId: resolvedIdx !== null ? formatCanonicalSimId(resolvedIdx) : maskMsisdnAeg043p(trimmed),
        archived,
      },
    };
  }
}

export const fleetSimCrudService = new FleetSimCrudService();
