/**
 * fleetSimCrud.service.ts — Stateful OOP service for WhatsApp Fleet SIM CRUD,
 * canonical phoneDigits keying, UNDER_REVIEW & SOVEREIGN_MASTER locks, safe teardown,
 * and live Socket.io fleet broadcasts.
 * AEG-042 (<350 lines) | AEG-046 (Hybrid OOP/FP) | AEG-043-P
 */

import fs from 'node:fs';
import path from 'node:path';
import { LINDA_SESSIONS_PATH } from '../../../config/env.js';
import {
  isPrimaryMasterAccount, loadPoolAccountsConfig, normalizePhoneDigits as normalizeDigitsOnly,
  removePoolAccountBySim, savePoolAccountsConfig, type PoolAccountConfig,
} from '../lindaPoolAccountsConfig.js';
import { lindaMultiSimPool } from '../LindaMultiSimPoolService.js';
import { cleanStaleChromiumLocks } from '../fleetLockHygieneIo.service.js';
import {
  formatPhoneSessionId, isReservedUnderReviewDigits, isSovereignMasterPhone,
  maskMsisdnAeg043p, normalizePhoneDigits, resolveCanonicalAuthDir,
} from './fleetCanonicalIndex.fp.js';
import { archiveCanonicalSnapshotToRetired } from './fleetCanonicalSnapshot.service.js';
import { fleetRolePolicyService } from './fleetRolePolicy.service.js';
import { CANONICAL_AUTH_ROOT_DIR, CANONICAL_BACKUPS_ROOT_DIR } from './fleetRoles.constants.js';
import { fleetTelemetryBroadcaster } from './fleetTelemetryBroadcaster.service.js';
import { whatsAppFleetPersistenceService } from '../WhatsAppFleetPersistenceService.js';
import { isSimUnderReview, maskPhoneLast4, resolveEffectiveSimStatus, type FleetSimHealthEntry } from './fleetTelemetryPayload.fp.js';
import {
  findDuplicateFleetSim, isValidFleetRole, isValidPacingProfile, normalizeAndValidateE164,
  resolveHourlyLimit, resolvePoolRole, resolveSimTier, type FleetSimInput, type FleetSimRole, type FleetSimUpdateInput,
} from './fleetSimCrud.fp.js';
import type { FleetCrudResult, FleetCrudPathOptions } from './fleetSimCrud.types.js';

export type { FleetCrudResult, FleetCrudPathOptions };

class FleetSimCrudService {
  private getAuthRoot(opts?: FleetCrudPathOptions): string {
    return path.resolve(opts?.authRoot ?? process.env.WWEBJS_AUTH_ROOT ?? CANONICAL_AUTH_ROOT_DIR);
  }

  private getBackupsRoot(opts?: FleetCrudPathOptions): string {
    return path.resolve(opts?.backupsRoot ?? process.env.WWEBJS_BACKUPS_ROOT ?? CANONICAL_BACKUPS_ROOT_DIR);
  }

  private purgeSessionDir(sessionDir: string): void {
    if (!fs.existsSync(sessionDir)) return;
    cleanStaleChromiumLocks(path.dirname(sessionDir), path.basename(sessionDir).replace(/^session-/, ''));
    try { fs.rmSync(sessionDir, { recursive: true, force: true }); } catch { /* best-effort */ }
  }

  private async teardownOldSession(account: PoolAccountConfig, authRoot: string): Promise<void> {
    lindaMultiSimPool.clearSimErrorCooldown(account.phoneNumber);
    const engine = lindaMultiSimPool.getEngineForAccount(account) as unknown as { destroy?: () => Promise<void> } | null;
    if (engine && typeof engine.destroy === 'function') {
      try { await engine.destroy(); } catch { /* best-effort */ }
    }
    const digits = normalizePhoneDigits(account.phoneNumber || account.id);
    if (digits) this.purgeSessionDir(resolveCanonicalAuthDir(authRoot, digits));
    this.purgeSessionDir(path.resolve(LINDA_SESSIONS_PATH, account.sessionId));
  }

  private findMatchingAccount(accounts: readonly PoolAccountConfig[], identifier: string): number {
    const trimmed = identifier.trim();
    const targetDigits = normalizePhoneDigits(trimmed) ?? normalizeDigitsOnly(trimmed);
    return accounts.findIndex((a) => {
      const accDigits = normalizeDigitsOnly(a.phoneNumber);
      return a.id === trimmed || a.sessionId === trimmed || (targetDigits && accDigits === targetDigits) || (trimmed.startsWith('***') && accDigits.endsWith(trimmed.slice(3)));
    });
  }

  private isMasterIdentifier(identifier: string, account?: PoolAccountConfig): boolean {
    if (isSovereignMasterPhone(identifier)) return true;
    return Boolean(account && isPrimaryMasterAccount(account));
  }

  public broadcastFleetSnapshot(accounts: PoolAccountConfig[]): void {
    const entries: FleetSimHealthEntry[] = accounts.map((acc) => {
      const digits = normalizeDigitsOnly(acc.phoneNumber);
      const inCooldown = lindaMultiSimPool.isSimInCooldown(acc.phoneNumber);
      return {
        phoneDigits: digits,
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

  private prepareAddSim(input: FleetSimInput, opts?: FleetCrudPathOptions): FleetCrudResult<{ newSim: PoolAccountConfig; digits: string }> {
    const phoneCheck = normalizeAndValidateE164(input.phoneNumber);
    if (!phoneCheck.valid) return { ok: false, statusCode: 400, error: phoneCheck.error, code: 'INVALID_E164' };
    if (isReservedUnderReviewDigits(phoneCheck.digits) || isSimUnderReview(phoneCheck.digits)) {
      return { ok: false, statusCode: 409, error: `SIM ${maskMsisdnAeg043p(phoneCheck.digits)} is UNDER_REVIEW and read-only.`, code: 'SIM_UNDER_REVIEW' };
    }
    if (input.role !== undefined && !isValidFleetRole(input.role)) return { ok: false, statusCode: 400, error: 'Invalid role', code: 'INVALID_ROLE' };
    if (input.pacingProfile !== undefined && !isValidPacingProfile(input.pacingProfile)) return { ok: false, statusCode: 400, error: 'Invalid pacingProfile', code: 'INVALID_PACING_PROFILE' };

    const accounts = loadPoolAccountsConfig(opts?.configPath);
    const duplicate = findDuplicateFleetSim(accounts, phoneCheck.digits);
    const role: FleetSimRole = input.role === 'master' ? 'hunter' : (input.role ?? 'hunter');
    const authRoot = this.getAuthRoot(opts);
    const sessionId = formatPhoneSessionId(phoneCheck.digits);

    if (duplicate) {
      const updatedSim: PoolAccountConfig = {
        ...duplicate,
        id: phoneCheck.digits,
        phoneNumber: phoneCheck.e164,
        sessionId,
        displayName: String(input.label ?? '').trim() || duplicate.displayName,
        role: input.role !== undefined ? resolvePoolRole(role) : duplicate.role,
        simTier: input.pacingProfile !== undefined || input.role !== undefined ? resolveSimTier(role, input.pacingProfile) : duplicate.simTier,
        hourlyLimit: input.pacingProfile !== undefined || input.role !== undefined ? resolveHourlyLimit(role, input.pacingProfile) : duplicate.hourlyLimit,
      };
      fs.mkdirSync(resolveCanonicalAuthDir(authRoot, phoneCheck.digits), { recursive: true });
      cleanStaleChromiumLocks(authRoot, phoneCheck.digits);
      const updated = accounts.map((acc) => (acc.id === duplicate.id ? updatedSim : acc));
      savePoolAccountsConfig(updated, opts?.configPath);
      lindaMultiSimPool.upsertPoolAccount(updatedSim);
      this.broadcastFleetSnapshot(updated);
      return { ok: true, statusCode: 200, data: { newSim: updatedSim, digits: phoneCheck.digits } };
    }

    const newSim: PoolAccountConfig = {
      id: phoneCheck.digits,
      phoneNumber: phoneCheck.e164,
      sessionId,
      displayName: String(input.label ?? '').trim() || `Hunter SIM (${maskMsisdnAeg043p(phoneCheck.e164)})`,
      role: resolvePoolRole(role),
      simTier: resolveSimTier(role, input.pacingProfile),
      hourlyLimit: resolveHourlyLimit(role, input.pacingProfile),
    };
    fs.mkdirSync(resolveCanonicalAuthDir(authRoot, phoneCheck.digits), { recursive: true });
    cleanStaleChromiumLocks(authRoot, phoneCheck.digits);
    const updated = [...accounts, newSim];
    savePoolAccountsConfig(updated, opts?.configPath);
    lindaMultiSimPool.upsertPoolAccount(newSim);
    this.broadcastFleetSnapshot(updated);
    return { ok: true, statusCode: 201, data: { newSim, digits: phoneCheck.digits } };
  }

  public addSim(input: FleetSimInput, opts?: FleetCrudPathOptions): FleetCrudResult {
    const prep = this.prepareAddSim(input, opts);
    if (!prep.ok || !prep.data) return { ok: false, statusCode: prep.statusCode, error: prep.error, code: prep.code };
    const { newSim, digits } = prep.data;
    void fleetRolePolicyService.registerPairedSim({ phoneDigits: digits, rawPhone: digits, displayName: newSim.displayName }).catch(() => undefined);
    return { ok: true, statusCode: 201, data: newSim };
  }

  public async addSimAsync(input: FleetSimInput, opts?: FleetCrudPathOptions): Promise<FleetCrudResult> {
    const prep = this.prepareAddSim(input, opts);
    if (!prep.ok || !prep.data) return { ok: false, statusCode: prep.statusCode, error: prep.error, code: prep.code };
    const { newSim, digits } = prep.data;
    await fleetRolePolicyService.registerPairedSim({ phoneDigits: digits, rawPhone: digits, displayName: newSim.displayName });
    return { ok: true, statusCode: 201, data: newSim };
  }

  public async updateSim(identifier: string, input: FleetSimUpdateInput, opts?: FleetCrudPathOptions): Promise<FleetCrudResult> {
    const accounts = loadPoolAccountsConfig(opts?.configPath);
    const index = this.findMatchingAccount(accounts, identifier);
    if (index === -1) return { ok: false, statusCode: 404, error: `SIM ${maskMsisdnAeg043p(identifier)} not found`, code: 'SIM_NOT_FOUND' };

    const existing = accounts[index];
    if (isReservedUnderReviewDigits(existing.phoneNumber) || isSimUnderReview(existing.phoneNumber) || (await fleetRolePolicyService.isSimUnderReview(existing.phoneNumber || existing.id))) {
      return { ok: false, statusCode: 409, error: `SIM ${maskMsisdnAeg043p(existing.phoneNumber)} is UNDER_REVIEW and strictly read-only.`, code: 'SIM_UNDER_REVIEW' };
    }
    if (this.isMasterIdentifier(identifier, existing) && ((input.role && input.role !== 'master') || input.phoneNumber !== undefined)) {
      return { ok: false, statusCode: 403, error: 'SOVEREIGN_MASTER (***0056) cannot be downgraded or reassigned.', code: 'SOVEREIGN_MASTER_LOCKED' };
    }

    let nextId = existing.id;
    let nextPhone = existing.phoneNumber;
    let nextSessionId = existing.sessionId;
    let teardownPerformed = false;
    if (input.phoneNumber !== undefined) {
      const phoneCheck = normalizeAndValidateE164(input.phoneNumber);
      if (!phoneCheck.valid) return { ok: false, statusCode: 400, error: phoneCheck.error, code: 'INVALID_E164' };
      if (isReservedUnderReviewDigits(phoneCheck.digits)) return { ok: false, statusCode: 409, error: 'SIM is UNDER_REVIEW and read-only.', code: 'SIM_UNDER_REVIEW' };
      const duplicate = findDuplicateFleetSim(accounts, phoneCheck.digits, existing.id);
      if (duplicate) return { ok: false, statusCode: 409, error: `Phone number ${maskMsisdnAeg043p(phoneCheck.digits)} is already assigned to ${duplicate.displayName}.`, code: 'DUPLICATE_PHONE_NUMBER' };
      if (normalizeDigitsOnly(existing.phoneNumber) !== phoneCheck.digits) {
        await this.teardownOldSession(existing, this.getAuthRoot(opts));
        nextId = phoneCheck.digits;
        nextPhone = phoneCheck.e164;
        nextSessionId = formatPhoneSessionId(phoneCheck.digits);
        teardownPerformed = true;
      }
    }

    const updatedSim: PoolAccountConfig = {
      ...existing, id: nextId, phoneNumber: nextPhone, sessionId: nextSessionId,
      displayName: input.label !== undefined && input.label.trim() ? input.label.trim() : existing.displayName,
      role: input.role ? resolvePoolRole(input.role) : existing.role,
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

  public async deleteSim(identifier: string, opts?: FleetCrudPathOptions): Promise<FleetCrudResult<{ phoneDigits: string; maskedPhone: string; archived: boolean }>> {
    const trimmed = String(identifier ?? '').trim();
    if (!trimmed) return { ok: false, statusCode: 400, error: 'Invalid phoneDigits', code: 'INVALID_PHONE_DIGITS' };

    const accounts = loadPoolAccountsConfig(opts?.configPath);
    const idx = this.findMatchingAccount(accounts, trimmed);
    const matchedAccount = idx >= 0 ? accounts[idx] : undefined;
    const policy = await fleetRolePolicyService.getPolicyBySim(trimmed);

    if (this.isMasterIdentifier(trimmed, matchedAccount) || policy?.roleTier === 'SOVEREIGN_MASTER') {
      return { ok: false, statusCode: 403, error: 'SOVEREIGN_MASTER (***0056) is permanently locked and cannot be deleted.', code: 'SOVEREIGN_MASTER_LOCKED' };
    }
    const underReview =
      isReservedUnderReviewDigits(trimmed) || isSimUnderReview(trimmed) ||
      (matchedAccount ? isReservedUnderReviewDigits(matchedAccount.phoneNumber) || isSimUnderReview(matchedAccount.phoneNumber) : false) ||
      (await fleetRolePolicyService.isSimUnderReview(trimmed)) || policy?.approvalStatus === 'UNDER_REVIEW';
    if (underReview) {
      return { ok: false, statusCode: 409, error: `SIM ${maskMsisdnAeg043p(trimmed)} is UNDER_REVIEW and strictly read-only.`, code: 'SIM_UNDER_REVIEW' };
    }

    const resolvedDigits = policy?.phoneDigits ?? (matchedAccount ? normalizePhoneDigits(matchedAccount.phoneNumber || matchedAccount.id) : null) ?? normalizePhoneDigits(trimmed);
    if (!matchedAccount && !policy && !resolvedDigits) {
      return { ok: false, statusCode: 404, error: `SIM ${maskMsisdnAeg043p(trimmed)} not found`, code: 'SIM_NOT_FOUND' };
    }

    const phoneDigits = resolvedDigits ?? trimmed;
    const authRoot = this.getAuthRoot(opts);
    if (matchedAccount) await this.teardownOldSession(matchedAccount, authRoot);
    else if (/^\d{7,15}$/.test(phoneDigits)) this.purgeSessionDir(resolveCanonicalAuthDir(authRoot, phoneDigits));

    const archived = /^\d{7,15}$/.test(phoneDigits)
      ? archiveCanonicalSnapshotToRetired({ phoneDigits, backupsRoot: this.getBackupsRoot(opts), isUnderReview: false }).archived : false;
    if (policy) await fleetRolePolicyService.removeUnlockedSimPolicy(policy.phoneDigits);

    const remaining = removePoolAccountBySim(phoneDigits, { configPath: opts?.configPath });
    lindaMultiSimPool.removePoolAccount(phoneDigits);
    const sessionId = matchedAccount?.sessionId ?? (/^\d{7,15}$/.test(phoneDigits) ? formatPhoneSessionId(phoneDigits) : `session-${phoneDigits}`);
    void whatsAppFleetPersistenceService.recordLifecycleEvent({
      phoneDigits, sessionId, eventType: 'DISCONNECTED', state: 'DISCONNECTED', reason: 'SIM_DELETED',
    } as Parameters<typeof whatsAppFleetPersistenceService.recordLifecycleEvent>[0]).catch(() => undefined);
    this.broadcastFleetSnapshot(remaining);
    return { ok: true, statusCode: 200, data: { phoneDigits, maskedPhone: maskMsisdnAeg043p(phoneDigits), archived } };
  }
}

export const fleetSimCrudService = new FleetSimCrudService();
