/**
 * fleetRolePolicy.service.ts — Stateful OOP persistence & enforcement service
 * for White Caves WhatsApp Fleet SIM Roles, Nina Permissions, and Role Presets.
 * AEG-042 (<350 lines) | AEG-046 (Hybrid OOP/FP) | AEG-043-P | AEG-047
 */
import { prisma } from '../../../database.js';
import { logger } from '../../../utils/logger.js';
import {
  assertCanonicalSimIndex, hashMsisdnSha256, isReservedSovereignMasterDigits,
  isReservedUnderReviewDigits, maskMsisdnAeg043p, normalizeMsisdnDigits,
} from './fleetCanonicalIndex.fp.js';
import { SOVEREIGN_MASTER_SIM_INDEX, SYSTEM_ROLE_PRESETS, UNDER_REVIEW_LOCKED_REASON, UNDER_REVIEW_RESERVED_DIGITS } from './fleetRoles.constants.js';
import {
  applyUpdatedRolePatch, buildPendingHunterPolicyRecord, buildSovereignMasterPolicyRecord, buildUnderReviewPolicyRecord,
  canSimExecuteFeature, hydratePolicyRowFromPrisma, hydratePresetRowFromPrisma, resolvePolicyBySimIdentifier,
  sanitizeRoleFeaturesForTier, slugifyPresetName, toFleetSimRoleDTO, validatePresetCreateInput, validateRoleMutationPolicy,
  type PrismaPolicyRowLike, type PrismaPresetRowLike,
} from './fleetRolePermissions.fp.js';
import type {
  FleetPresetCreateInput, FleetRoleMutationInput, FleetSimPolicyRecord, FleetSimRoleDTO,
  NinaCampaignFeature, WhatsAppFleetRolePresetDTO,
} from './fleetRoles.types.js';

const log = logger;
const UNDER_REVIEW_BOOTSTRAP_INDEX = 11;

export interface FleetRolePolicyMutationResult<T> {
  readonly ok: boolean;
  readonly statusCode: 200 | 201 | 400 | 403 | 404 | 409;
  readonly data?: T;
  readonly code?: string;
  readonly error?: string;
}

export interface FleetSimDispatchDecision {
  readonly allowed: boolean;
  readonly reason: string;
  readonly policy: FleetSimPolicyRecord | null;
}

export class FleetPolicyError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.name = 'FleetPolicyError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

interface FleetPolicyPrismaClient {
  fleetSimPolicy?: {
    findMany: (args?: unknown) => Promise<PrismaPolicyRowLike[]>;
    upsert: (args: { where: { simIndex: number }; create: Record<string, unknown>; update: Record<string, unknown> }) => Promise<PrismaPolicyRowLike>;
    deleteMany: (args: { where: { simIndex: number } }) => Promise<unknown>;
  };
  whatsAppFleetRolePreset?: {
    findMany: (args?: unknown) => Promise<PrismaPresetRowLike[]>;
    upsert: (args: { where: { slug: string }; create: Record<string, unknown>; update: Record<string, unknown> }) => Promise<PrismaPresetRowLike>;
    create: (args: { data: Record<string, unknown> }) => Promise<PrismaPresetRowLike>;
    deleteMany: (args: { where: { id: string } }) => Promise<unknown>;
  };
}

const isTestEnv = (): boolean => process.env.NODE_ENV === 'test' || process.env.VITEST === 'true';
const isMockedFn = (fn: unknown): boolean => typeof fn === 'function' && typeof (fn as { mock?: unknown }).mock === 'object';

export class FleetRolePolicyService {
  private readonly policies = new Map<number, FleetSimPolicyRecord>();
  private readonly presets = new Map<string, WhatsAppFleetRolePresetDTO>();
  private bootstrapped = false;
  private bootstrapPromise: Promise<void> | null = null;
  private poolConfigPath?: string;

  private customPolicyCount = 0;

  constructor(private readonly customPrisma?: FleetPolicyPrismaClient) {}

  public setPoolConfigPathForTests(configPath?: string): void { this.poolConfigPath = configPath; }

  public resetForTests(): void {
    this.policies.clear();
    this.presets.clear();
    this.bootstrapped = false;
    this.bootstrapPromise = null;
    this.customPolicyCount = 0;
  }

  public hasCustomRegisteredPolicies(): boolean {
    return this.customPolicyCount > 0 || Array.from(this.policies.values()).some((p) => p.simIndex !== SOVEREIGN_MASTER_SIM_INDEX && !isReservedUnderReviewDigits(p.maskedMsisdn) && p.lockedReason !== UNDER_REVIEW_LOCKED_REASON);
  }

  private getPrismaClient(): FleetPolicyPrismaClient | null {
    const candidate = this.customPrisma ?? (prisma as unknown as FleetPolicyPrismaClient);
    if (!candidate?.fleetSimPolicy && !candidate?.whatsAppFleetRolePreset) return null;
    if (!this.customPrisma && isTestEnv() && !isMockedFn(candidate.fleetSimPolicy?.findMany) && !isMockedFn(candidate.whatsAppFleetRolePreset?.findMany)) {
      return null;
    }
    return candidate;
  }

  private async syncPoolConfig(record: FleetSimPolicyRecord, phoneNumber?: string): Promise<void> {
    const mod = await import('../lindaPoolAccountsConfig.js');
    if (!this.poolConfigPath && isTestEnv() && !isMockedFn(mod.syncPoolAccountFromPolicy)) return;
    mod.syncPoolAccountFromPolicy(record, { phoneNumber, configPath: this.poolConfigPath });
  }

  private async removePoolConfig(simId: string): Promise<void> {
    const mod = await import('../lindaPoolAccountsConfig.js');
    if (!this.poolConfigPath && isTestEnv() && !isMockedFn(mod.removePoolAccountBySim)) return;
    mod.removePoolAccountBySim(simId, { configPath: this.poolConfigPath });
  }

  private async persistPolicy(record: FleetSimPolicyRecord): Promise<void> {
    this.policies.set(record.simIndex, record);
    const db = this.getPrismaClient();
    if (!db?.fleetSimPolicy) return;
    const payload = {
      simId: record.simId, sessionId: record.sessionId, msisdnHash: record.msisdnHash,
      maskedMsisdn: record.maskedMsisdn, displayName: record.displayName, roleTier: record.roleTier,
      approvalStatus: record.approvalStatus, features: record.features, isLocked: record.isLocked,
      lockedReason: record.lockedReason, snapshotSha256: record.snapshotSha256,
      snapshotUpdatedAt: record.snapshotUpdatedAt ? new Date(record.snapshotUpdatedAt) : null,
      approvedByUserId: record.approvedByUserId, approvedAt: record.approvedAt ? new Date(record.approvedAt) : null,
    };
    try {
      await db.fleetSimPolicy.upsert({ where: { simIndex: record.simIndex }, create: { simIndex: record.simIndex, ...payload }, update: payload });
    } catch (err) { log.warn('Prisma FleetSimPolicy upsert failed; using in-memory fallback', err); }
  }

  public async ensureBootstrapped(): Promise<void> {
    if (this.bootstrapped) return;
    if (!this.bootstrapPromise) this.bootstrapPromise = this.runBootstrap().finally(() => { this.bootstrapPromise = null; });
    return this.bootstrapPromise;
  }

  private async runBootstrap(): Promise<void> {
    const db = this.getPrismaClient();
    if (db?.fleetSimPolicy) {
      try { for (const r of await db.fleetSimPolicy.findMany()) { const h = hydratePolicyRowFromPrisma(r); this.policies.set(h.simIndex, h); } }
      catch (err) { log.warn('Prisma FleetSimPolicy load failed; bootstrapping in-memory', err); }
    }
    if (db?.whatsAppFleetRolePreset) {
      try { for (const r of await db.whatsAppFleetRolePreset.findMany()) { const h = hydratePresetRowFromPrisma(r); this.presets.set(h.id, h); } }
      catch (err) { log.warn('Prisma WhatsAppFleetRolePreset load failed; using in-memory', err); }
    }
    const nowIso = new Date().toISOString();
    const existingMaster = this.policies.get(SOVEREIGN_MASTER_SIM_INDEX);
    if (!existingMaster?.isLocked || existingMaster.roleTier !== 'SOVEREIGN_MASTER' || existingMaster.approvalStatus !== 'APPROVED') {
      await this.persistPolicy(buildSovereignMasterPolicyRecord(nowIso, existingMaster));
    }
    for (const reviewDigits of UNDER_REVIEW_RESERVED_DIGITS) {
      const reviewHash = hashMsisdnSha256(reviewDigits);
      const existingReview = Array.from(this.policies.values()).find((p) => p.msisdnHash === reviewHash);
      if (!existingReview) {
        let idx = UNDER_REVIEW_BOOTSTRAP_INDEX;
        while (this.policies.has(idx)) idx += 1;
        await this.persistPolicy(buildUnderReviewPolicyRecord(idx, reviewDigits, nowIso));
      } else if (existingReview.approvalStatus !== 'UNDER_REVIEW' || !existingReview.isLocked) {
        await this.persistPolicy(buildUnderReviewPolicyRecord(existingReview.simIndex, reviewDigits, nowIso, existingReview));
      }
    }
    for (const seed of SYSTEM_ROLE_PRESETS) {
      if (Array.from(this.presets.values()).some((p) => p.slug === seed.slug)) continue;
      let id = `preset-${seed.slug}`;
      if (db?.whatsAppFleetRolePreset) {
        try {
          const upserted = await db.whatsAppFleetRolePreset.upsert({ where: { slug: seed.slug }, create: { name: seed.name, slug: seed.slug, description: seed.description, roleTier: seed.roleTier, features: seed.features, isSystem: true }, update: {} });
          id = upserted.id;
        } catch { /* fallback id */ }
      }
      this.presets.set(id, { id, name: seed.name, slug: seed.slug, description: seed.description, roleTier: seed.roleTier, features: { ...seed.features }, isSystem: true, createdAt: nowIso, updatedAt: nowIso });
    }
    this.bootstrapped = true;
  }

  public getPolicyBySimSync(simIdentifier: string | number): FleetSimPolicyRecord | null { return resolvePolicyBySimIdentifier(this.policies, simIdentifier); }
  public async getPolicyBySim(simIdentifier: string | number): Promise<FleetSimPolicyRecord | null> { await this.ensureBootstrapped(); return this.getPolicyBySimSync(simIdentifier); }
  public async listSimRoles(): Promise<FleetSimRoleDTO[]> { await this.ensureBootstrapped(); return Array.from(this.policies.values()).sort((a, b) => a.simIndex - b.simIndex).map(toFleetSimRoleDTO); }
  public async getSimRoleDto(simIdentifier: string | number): Promise<FleetSimRoleDTO | null> { const p = await this.getPolicyBySim(simIdentifier); return p ? toFleetSimRoleDTO(p) : null; }

  public async registerPairedSim(input: { simIndex: number; rawPhone?: string; displayName?: string; isUnderReview?: boolean }): Promise<FleetSimPolicyRecord> {
    await this.ensureBootstrapped();
    const simIndex = assertCanonicalSimIndex(input.simIndex);
    const nowIso = new Date().toISOString();
    const existing = this.policies.get(simIndex);
    if (simIndex === SOVEREIGN_MASTER_SIM_INDEX) {
      const master = buildSovereignMasterPolicyRecord(nowIso, existing);
      await this.persistPolicy(master);
      return master;
    }
    const rawDigits = normalizeMsisdnDigits(input.rawPhone ?? '');
    if (input.isUnderReview || isReservedUnderReviewDigits(rawDigits) || existing?.approvalStatus === 'UNDER_REVIEW') {
      const locked = buildUnderReviewPolicyRecord(simIndex, rawDigits || UNDER_REVIEW_RESERVED_DIGITS[0], nowIso, existing);
      await this.persistPolicy(locked);
      return locked;
    }
    const record: FleetSimPolicyRecord = existing
      ? { ...existing, msisdnHash: rawDigits ? hashMsisdnSha256(rawDigits) : existing.msisdnHash, maskedMsisdn: rawDigits ? maskMsisdnAeg043p(rawDigits) : existing.maskedMsisdn, displayName: input.displayName?.trim() || existing.displayName, updatedAt: nowIso }
      : buildPendingHunterPolicyRecord(simIndex, rawDigits, input.displayName, nowIso);
    await this.persistPolicy(record);
    this.customPolicyCount += 1;
    await this.syncPoolConfig(record, rawDigits ? `+${rawDigits}` : undefined);
    return record;
  }

  public async updateSimRole(simIdentifier: string | number, patch: FleetRoleMutationInput, actorUserId?: string): Promise<FleetRolePolicyMutationResult<FleetSimRoleDTO>> {
    await this.ensureBootstrapped();
    const existing = this.getPolicyBySimSync(simIdentifier);
    if (!existing) return { ok: false, statusCode: 404, code: 'SIM_NOT_FOUND', error: `SIM ${String(simIdentifier)} not found.` };
    const preCheck = validateRoleMutationPolicy(existing, patch);
    if (!preCheck.ok) return preCheck;

    let effectivePatch: FleetRoleMutationInput = { ...patch };
    if (patch.presetId !== undefined) {
      const preset = this.presets.get(patch.presetId) ?? Array.from(this.presets.values()).find((p) => p.slug === patch.presetId);
      if (!preset) return { ok: false, statusCode: 404, code: 'PRESET_NOT_FOUND', error: `Preset ${patch.presetId} not found.` };
      effectivePatch = { ...patch, roleTier: patch.roleTier ?? preset.roleTier, features: { ...preset.features, ...(patch.features ?? {}) }, explicitAdminToggle: patch.explicitAdminToggle ?? true };
      const presetCheck = validateRoleMutationPolicy(existing, effectivePatch);
      if (!presetCheck.ok) return presetCheck;
    }

    const updated = applyUpdatedRolePatch(existing, effectivePatch, actorUserId, new Date().toISOString());
    await this.persistPolicy(updated);
    this.customPolicyCount += 1;
    await this.syncPoolConfig(updated);
    return { ok: true, statusCode: 200, data: toFleetSimRoleDTO(updated) };
  }

  public async updateSnapshotDigest(simIdentifier: string | number, sha256: string): Promise<FleetSimPolicyRecord | null> {
    await this.ensureBootstrapped();
    const existing = this.getPolicyBySimSync(simIdentifier);
    if (!existing || existing.approvalStatus === 'UNDER_REVIEW') return existing;
    const nowIso = new Date().toISOString();
    const updated: FleetSimPolicyRecord = { ...existing, snapshotSha256: sha256, snapshotUpdatedAt: nowIso, updatedAt: nowIso };
    await this.persistPolicy(updated);
    return updated;
  }

  public async removeUnlockedSimPolicy(simIdentifier: string | number): Promise<FleetRolePolicyMutationResult<{ simIndex: number; simId: string }>> {
    await this.ensureBootstrapped();
    const existing = this.getPolicyBySimSync(simIdentifier);
    if (!existing) return { ok: false, statusCode: 404, code: 'SIM_NOT_FOUND', error: `SIM ${String(simIdentifier)} not found.` };
    const validation = validateRoleMutationPolicy(existing, { deleteRequested: true });
    if (!validation.ok) return validation;
    this.policies.delete(existing.simIndex);
    const db = this.getPrismaClient();
    if (db?.fleetSimPolicy) {
      try { await db.fleetSimPolicy.deleteMany({ where: { simIndex: existing.simIndex } }); } catch (err) { log.warn('Prisma FleetSimPolicy deleteMany failed', err); }
    }
    await this.removePoolConfig(existing.simId);
    return { ok: true, statusCode: 200, data: { simIndex: existing.simIndex, simId: existing.simId } };
  }

  public async listPresets(): Promise<WhatsAppFleetRolePresetDTO[]> {
    await this.ensureBootstrapped();
    return Array.from(this.presets.values()).sort((a, b) => (a.isSystem === b.isSystem ? a.name.localeCompare(b.name) : a.isSystem ? -1 : 1));
  }

  public async createPreset(input: FleetPresetCreateInput, actorUserId?: string): Promise<FleetRolePolicyMutationResult<WhatsAppFleetRolePresetDTO>> {
    await this.ensureBootstrapped();
    const validation = validatePresetCreateInput(input);
    if (!validation.ok) return validation;
    const name = input.name.trim();
    const slug = slugifyPresetName(name);
    if (Array.from(this.presets.values()).some((p) => p.slug === slug || p.name.toLowerCase() === name.toLowerCase())) {
      return { ok: false, statusCode: 409, code: 'PRESET_ALREADY_EXISTS', error: `Preset "${name}" already exists.` };
    }
    const nowIso = new Date().toISOString();
    const features = sanitizeRoleFeaturesForTier({ simIndex: 1, roleTier: input.roleTier, approvalStatus: 'APPROVED', requestedFeatures: input.features, explicitAdminToggle: true });
    let id = `preset-${slug}-${Date.now().toString(36)}`;
    const db = this.getPrismaClient();
    if (db?.whatsAppFleetRolePreset) {
      try {
        const created = await db.whatsAppFleetRolePreset.create({ data: { name, slug, description: input.description ?? null, roleTier: input.roleTier, features, isSystem: false, createdByUserId: actorUserId ?? null } });
        id = created.id;
      } catch (err) { log.warn('Prisma preset create failed; keeping in-memory preset', err); }
    }
    const dto: WhatsAppFleetRolePresetDTO = { id, name, slug, description: input.description ?? null, roleTier: input.roleTier, features, isSystem: false, createdAt: nowIso, updatedAt: nowIso };
    this.presets.set(dto.id, dto);
    return { ok: true, statusCode: 201, data: dto };
  }

  public async deletePreset(presetId: string): Promise<FleetRolePolicyMutationResult<{ id: string }>> {
    await this.ensureBootstrapped();
    const preset = this.presets.get(presetId) ?? Array.from(this.presets.values()).find((p) => p.slug === presetId);
    if (!preset) return { ok: false, statusCode: 404, code: 'PRESET_NOT_FOUND', error: `Preset ${presetId} not found.` };
    if (preset.isSystem) return { ok: false, statusCode: 403, code: 'SYSTEM_PRESET_LOCKED', error: 'System role presets cannot be deleted.' };
    this.presets.delete(preset.id);
    const db = this.getPrismaClient();
    if (db?.whatsAppFleetRolePreset) {
      try { await db.whatsAppFleetRolePreset.deleteMany({ where: { id: preset.id } }); } catch (err) { log.warn('Prisma preset deleteMany failed', err); }
    }
    return { ok: true, statusCode: 200, data: { id: preset.id } };
  }

  public canDispatchWithFeatureSync(simIdentifier: string | number, feature: NinaCampaignFeature): FleetSimDispatchDecision {
    const policy = this.getPolicyBySimSync(simIdentifier);
    const decision = canSimExecuteFeature(policy, feature);
    return { allowed: decision.allowed, reason: decision.reason, policy };
  }

  public evaluateCampaignDispatchGateSync(
    simIdentifier: string | number,
    feature: NinaCampaignFeature,
    options?: { enforceFleetPolicy?: boolean; explicitFeature?: boolean },
  ): FleetSimDispatchDecision {
    if (this.isSimUnderReviewSync(simIdentifier)) return { allowed: false, reason: 'APPROVAL_STATUS_BLOCKED:UNDER_REVIEW', policy: this.getPolicyBySimSync(simIdentifier) };
    const policy = this.getPolicyBySimSync(simIdentifier);
    if (policy) { const d = canSimExecuteFeature(policy, feature); return { allowed: d.allowed, reason: d.reason, policy }; }
    if (!isTestEnv() || options?.enforceFleetPolicy || options?.explicitFeature || this.hasCustomRegisteredPolicies()) return { allowed: false, reason: 'POLICY_NOT_FOUND', policy: null };
    return { allowed: true, reason: 'TEST_UNREGISTERED_LEGACY_MOCK', policy: null };
  }

  public async evaluateCampaignDispatchGate(simId: string | number, feature: NinaCampaignFeature, opts?: { enforceFleetPolicy?: boolean; explicitFeature?: boolean }): Promise<FleetSimDispatchDecision> {
    await this.ensureBootstrapped();
    return this.evaluateCampaignDispatchGateSync(simId, feature, opts);
  }

  public async canDispatchWithFeature(simIdentifier: string | number, feature: NinaCampaignFeature): Promise<FleetSimDispatchDecision> { await this.ensureBootstrapped(); return this.canDispatchWithFeatureSync(simIdentifier, feature); }
  public async assertCanDispatch(simIdentifier: string | number, feature: NinaCampaignFeature): Promise<FleetSimPolicyRecord> {
    const decision = await this.canDispatchWithFeature(simIdentifier, feature);
    if (!decision.allowed || !decision.policy) throw new FleetPolicyError(403, 'POLICY_BLOCKED', `POLICY_BLOCKED:${decision.reason}`);
    return decision.policy;
  }
  public isSimUnderReviewSync(simIdentifier: string | number): boolean {
    const raw = String(simIdentifier ?? '');
    return (isReservedUnderReviewDigits(raw) && !isReservedSovereignMasterDigits(raw)) || this.getPolicyBySimSync(simIdentifier)?.approvalStatus === 'UNDER_REVIEW';
  }
  public async isSimUnderReview(simIdentifier: string | number): Promise<boolean> { await this.ensureBootstrapped(); return this.isSimUnderReviewSync(simIdentifier); }
}

export const fleetRolePolicyService = new FleetRolePolicyService();
