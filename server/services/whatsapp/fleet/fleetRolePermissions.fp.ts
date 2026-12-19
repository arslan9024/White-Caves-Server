/**
 * fleetRolePermissions.fp.ts — Pure FP Nina permission engine, tier sanitization,
 * mutation validation, campaign feature resolution, policy builders, and AEG-043-P DTO projection.
 * AEG-042 (<350 lines) | AEG-046 (Pure FP, zero DB/FS side effects) | AEG-043-P
 */
import {
  ALL_FALSE_NINA_FEATURES, ALL_TRUE_NINA_FEATURES, DEFAULT_FEATURES_BY_TIER, MASTER_ALIASES_LOWER,
  NINA_CAMPAIGN_FEATURES, SOVEREIGN_MASTER_DIGITS, SOVEREIGN_MASTER_DISPLAY_NAME,
  SOVEREIGN_MASTER_LOCKED_REASON, SOVEREIGN_MASTER_SIM_INDEX, UNDER_REVIEW_LOCKED_REASON,
} from './fleetRoles.constants.js';
import {
  formatCanonicalSessionId, formatCanonicalSimId, hashMsisdnSha256,
  maskMsisdnAeg043p, normalizeMsisdnDigits, parseCanonicalSimIndex,
} from './fleetCanonicalIndex.fp.js';
import type {
  FleetPresetCreateInput, FleetRoleMutationInput, FleetSimApprovalStatus, FleetSimPolicyRecord,
  FleetSimRoleDTO, FleetSimRoleTier, NinaCampaignFeature, NinaFeaturePermissions, WhatsAppFleetRolePresetDTO,
} from './fleetRoles.types.js';

export type RoleMutationValidationResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly statusCode: 400 | 403 | 409; readonly code: string; readonly error: string };

export interface SimFeatureExecutionDecision { readonly allowed: boolean; readonly reason: string; }

export interface NinaCampaignContext {
  readonly campaignId?: string; readonly partId?: string; readonly mission?: string; readonly sequenceKey?: string;
  readonly trafficType?: string; readonly actionType?: string; readonly isColdOutreach?: boolean; readonly isAutoReply?: boolean;
}

export interface PrismaPolicyRowLike {
  simIndex: number; simId: string; sessionId: string; msisdnHash: string; maskedMsisdn: string;
  displayName: string; roleTier: FleetSimRoleTier; approvalStatus: FleetSimApprovalStatus;
  features: unknown; isLocked: boolean; lockedReason: string | null; snapshotSha256: string | null;
  snapshotUpdatedAt: Date | string | null; approvedByUserId: string | null; approvedAt: Date | string | null; updatedAt: Date | string;
}

export interface PrismaPresetRowLike {
  id: string; name: string; slug: string; description: string | null; roleTier: FleetSimRoleTier;
  features: unknown; isSystem: boolean; createdAt: Date | string; updatedAt: Date | string;
}

export function buildDefaultFeaturesForTier(roleTier: FleetSimRoleTier): NinaFeaturePermissions {
  return { ...DEFAULT_FEATURES_BY_TIER[roleTier] };
}

export function sanitizeRoleFeaturesForTier(params: {
  simIndex: number; roleTier: FleetSimRoleTier; approvalStatus: FleetSimApprovalStatus;
  requestedFeatures?: Partial<NinaFeaturePermissions>;
  existingPolicy?: Pick<FleetSimPolicyRecord, 'roleTier' | 'features'>; explicitAdminToggle?: boolean;
}): NinaFeaturePermissions {
  if (params.simIndex === SOVEREIGN_MASTER_SIM_INDEX || params.roleTier === 'SOVEREIGN_MASTER') return { ...ALL_TRUE_NINA_FEATURES };
  if (params.approvalStatus === 'UNDER_REVIEW') return { ...ALL_FALSE_NINA_FEATURES };
  const sameTier = params.existingPolicy?.roleTier === params.roleTier ? params.existingPolicy.features : undefined;
  const result: NinaFeaturePermissions = sameTier ? { ...sameTier } : buildDefaultFeaturesForTier(params.roleTier);
  const requested = params.requestedFeatures ?? {};
  for (const f of NINA_CAMPAIGN_FEATURES) {
    if (requested[f] !== undefined) result[f] = Boolean(requested[f]);
  }
  result.FLEET_ADMIN_OVERRIDE = false;
  if (params.roleTier === 'HUNTER') {
    result.OWNER_CONTACT_UNMASK = false;
  } else if (params.roleTier === 'SERVANT') {
    if (requested.OWNER_CONTACT_UNMASK !== undefined) {
      result.OWNER_CONTACT_UNMASK = params.explicitAdminToggle === true ? Boolean(requested.OWNER_CONTACT_UNMASK) : false;
    } else {
      result.OWNER_CONTACT_UNMASK = params.existingPolicy?.roleTier === 'SERVANT' ? Boolean(params.existingPolicy.features.OWNER_CONTACT_UNMASK) : false;
    }
  }
  return result;
}

export function validateRoleMutationPolicy(existing: FleetSimPolicyRecord, patch: FleetRoleMutationInput): RoleMutationValidationResult {
  if (existing.simIndex === SOVEREIGN_MASTER_SIM_INDEX || existing.roleTier === 'SOVEREIGN_MASTER') {
    const disablesFeature = patch.features !== undefined && NINA_CAMPAIGN_FEATURES.some((f) => patch.features?.[f] === false);
    if (patch.deleteRequested || patch.msisdnChanged || patch.presetId !== undefined || (patch.roleTier !== undefined && patch.roleTier !== 'SOVEREIGN_MASTER') || (patch.approvalStatus !== undefined && patch.approvalStatus !== 'APPROVED') || disablesFeature) {
      return { ok: false, statusCode: 403, code: 'SOVEREIGN_MASTER_LOCKED', error: 'sim-0 (SOVEREIGN_MASTER) is permanently locked and cannot be downgraded, disabled, reassigned, or deleted.' };
    }
    return { ok: true };
  }
  if (existing.approvalStatus === 'UNDER_REVIEW' || existing.lockedReason === UNDER_REVIEW_LOCKED_REASON) {
    return { ok: false, statusCode: 409, code: 'SIM_UNDER_REVIEW', error: 'SIM is UNDER_REVIEW and strictly read-only.' };
  }
  if (patch.roleTier === 'SOVEREIGN_MASTER') {
    return { ok: false, statusCode: 403, code: 'SOVEREIGN_MASTER_RESERVED_FOR_SIM_0', error: 'SOVEREIGN_MASTER role tier is reserved exclusively for sim-0.' };
  }
  if (patch.features?.FLEET_ADMIN_OVERRIDE === true) {
    return { ok: false, statusCode: 400, code: 'FLEET_ADMIN_OVERRIDE_FORBIDDEN', error: 'FLEET_ADMIN_OVERRIDE is locked exclusively to sim-0.' };
  }
  if ((patch.roleTier ?? existing.roleTier) === 'HUNTER' && patch.features?.OWNER_CONTACT_UNMASK === true) {
    return { ok: false, statusCode: 400, code: 'HUNTER_OWNER_UNMASK_FORBIDDEN', error: 'HUNTER SIMs cannot be granted OWNER_CONTACT_UNMASK (AEG-043-P).' };
  }
  return { ok: true };
}

export function canSimExecuteFeature(
  policy: Pick<FleetSimPolicyRecord, 'simIndex' | 'roleTier' | 'approvalStatus' | 'features'> | null | undefined,
  feature: NinaCampaignFeature,
): SimFeatureExecutionDecision {
  if (!policy) return { allowed: false, reason: 'POLICY_NOT_FOUND' };
  if (policy.approvalStatus !== 'APPROVED') return { allowed: false, reason: `APPROVAL_STATUS_BLOCKED:${policy.approvalStatus}` };
  if (policy.simIndex === SOVEREIGN_MASTER_SIM_INDEX) return { allowed: true, reason: 'SOVEREIGN_MASTER_APPROVED' };
  if (feature === 'FLEET_ADMIN_OVERRIDE') return { allowed: false, reason: 'FLEET_ADMIN_OVERRIDE_MASTER_ONLY' };
  if (feature === 'OWNER_CONTACT_UNMASK' && policy.roleTier === 'HUNTER') return { allowed: false, reason: 'HUNTER_OWNER_UNMASK_FORBIDDEN' };
  const enabled = Boolean(policy.features?.[feature]);
  return { allowed: enabled, reason: enabled ? `FEATURE_ALLOWED:${feature}` : `FEATURE_DISABLED:${feature}` };
}

export function resolveNinaFeatureForCampaign(ctx: NinaCampaignContext): NinaCampaignFeature {
  const tokens = [ctx.campaignId, ctx.partId, ctx.mission, ctx.sequenceKey, ctx.trafficType, ctx.actionType].filter(Boolean).join(' ').toLowerCase();
  if (/admin_override|fleet_admin/.test(tokens)) return 'FLEET_ADMIN_OVERRIDE';
  if (/unmask|owner_contact/.test(tokens)) return 'OWNER_CONTACT_UNMASK';
  if (/closing|negotiation|stage_2|part-3|hot_closing/.test(tokens)) return 'DEAL_CLOSING_NEGOTIATION';
  if (/document|ejari|kyc|title_deed/.test(tokens)) return 'DOCUMENT_COLLECTION';
  if (/viewing|tenant_followup/.test(tokens)) return 'VIEWING_SCHEDULER';
  if (ctx.isAutoReply || /warm|nurture|retention|followup|follow-up|renewal/.test(tokens)) return 'WARM_NURTURE_FOLLOWUP';
  if (/scout|inventory/.test(tokens)) return 'COLD_INVENTORY_SCOUT';
  return 'COLD_LEAD_OUTREACH';
}

export function computeDisabledFeaturesForPolicy(simIndex: number, roleTier: FleetSimRoleTier, approvalStatus: FleetSimApprovalStatus): NinaCampaignFeature[] {
  if (simIndex === SOVEREIGN_MASTER_SIM_INDEX || approvalStatus === 'UNDER_REVIEW') return [...NINA_CAMPAIGN_FEATURES];
  const disabled: NinaCampaignFeature[] = ['FLEET_ADMIN_OVERRIDE'];
  if (roleTier === 'HUNTER') disabled.push('OWNER_CONTACT_UNMASK');
  return disabled;
}

export function toFleetSimRoleDTO(record: FleetSimPolicyRecord): FleetSimRoleDTO {
  return {
    simIndex: record.simIndex, simId: record.simId, sessionId: record.sessionId,
    maskedMsisdn: maskMsisdnAeg043p(record.maskedMsisdn), displayName: record.displayName,
    roleTier: record.roleTier, approvalStatus: record.approvalStatus, features: { ...record.features },
    isLocked: record.isLocked, lockedReason: record.lockedReason,
    disabledFeatures: computeDisabledFeaturesForPolicy(record.simIndex, record.roleTier, record.approvalStatus),
    snapshotSha256: record.snapshotSha256, snapshotUpdatedAt: record.snapshotUpdatedAt,
    approvedAt: record.approvedAt, updatedAt: record.updatedAt,
  };
}

export function slugifyPresetName(name: string): string {
  return String(name ?? '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

export function validatePresetCreateInput(input: FleetPresetCreateInput): RoleMutationValidationResult {
  const trimmedName = String(input.name ?? '').trim();
  if (!trimmedName || !slugifyPresetName(trimmedName)) return { ok: false, statusCode: 400, code: 'INVALID_PRESET_NAME', error: 'Preset name must contain at least one alphanumeric character.' };
  if ((input.roleTier as string) === 'SOVEREIGN_MASTER') return { ok: false, statusCode: 403, code: 'SOVEREIGN_MASTER_RESERVED_FOR_SIM_0', error: 'Presets cannot target SOVEREIGN_MASTER.' };
  if (input.features?.FLEET_ADMIN_OVERRIDE === true) return { ok: false, statusCode: 400, code: 'FLEET_ADMIN_OVERRIDE_FORBIDDEN', error: 'FLEET_ADMIN_OVERRIDE cannot be enabled on a role preset.' };
  if (input.roleTier === 'HUNTER' && input.features?.OWNER_CONTACT_UNMASK === true) return { ok: false, statusCode: 400, code: 'HUNTER_OWNER_UNMASK_FORBIDDEN', error: 'HUNTER presets cannot enable OWNER_CONTACT_UNMASK (AEG-043-P).' };
  return { ok: true };
}

export function buildSovereignMasterPolicyRecord(nowIso: string, existing?: FleetSimPolicyRecord): FleetSimPolicyRecord {
  return {
    simIndex: SOVEREIGN_MASTER_SIM_INDEX, simId: formatCanonicalSimId(SOVEREIGN_MASTER_SIM_INDEX),
    sessionId: formatCanonicalSessionId(SOVEREIGN_MASTER_SIM_INDEX), msisdnHash: hashMsisdnSha256(SOVEREIGN_MASTER_DIGITS),
    maskedMsisdn: maskMsisdnAeg043p(SOVEREIGN_MASTER_DIGITS), displayName: existing?.displayName || SOVEREIGN_MASTER_DISPLAY_NAME,
    roleTier: 'SOVEREIGN_MASTER', approvalStatus: 'APPROVED', features: { ...ALL_TRUE_NINA_FEATURES },
    isLocked: true, lockedReason: SOVEREIGN_MASTER_LOCKED_REASON,
    snapshotSha256: existing?.snapshotSha256 ?? null, snapshotUpdatedAt: existing?.snapshotUpdatedAt ?? null,
    approvedByUserId: existing?.approvedByUserId ?? 'SYSTEM_BOOTSTRAP', approvedAt: existing?.approvedAt ?? nowIso, updatedAt: nowIso,
  };
}

export function buildUnderReviewPolicyRecord(simIndex: number, digits: string, nowIso: string, existing?: FleetSimPolicyRecord): FleetSimPolicyRecord {
  return {
    simIndex, simId: formatCanonicalSimId(simIndex), sessionId: formatCanonicalSessionId(simIndex),
    msisdnHash: hashMsisdnSha256(digits), maskedMsisdn: maskMsisdnAeg043p(digits),
    displayName: existing?.displayName || `Master Closer (${maskMsisdnAeg043p(digits)}) [UNDER REVIEW]`,
    roleTier: existing?.roleTier && existing.roleTier !== 'SOVEREIGN_MASTER' ? existing.roleTier : 'HUNTER',
    approvalStatus: 'UNDER_REVIEW', features: { ...ALL_FALSE_NINA_FEATURES },
    isLocked: true, lockedReason: UNDER_REVIEW_LOCKED_REASON,
    snapshotSha256: existing?.snapshotSha256 ?? null, snapshotUpdatedAt: existing?.snapshotUpdatedAt ?? null,
    approvedByUserId: null, approvedAt: null, updatedAt: nowIso,
  };
}

export function buildPendingHunterPolicyRecord(simIndex: number, rawDigits: string, displayName: string | undefined, nowIso: string): FleetSimPolicyRecord {
  const masked = rawDigits ? maskMsisdnAeg043p(rawDigits) : maskMsisdnAeg043p(String(simIndex));
  return {
    simIndex, simId: formatCanonicalSimId(simIndex), sessionId: formatCanonicalSessionId(simIndex),
    msisdnHash: rawDigits ? hashMsisdnSha256(rawDigits) : hashMsisdnSha256(`sim-${simIndex}`), maskedMsisdn: masked,
    displayName: displayName?.trim() || `WhatsApp SIM ${masked}`, roleTier: 'HUNTER', approvalStatus: 'PENDING',
    features: buildDefaultFeaturesForTier('HUNTER'), isLocked: false, lockedReason: null,
    snapshotSha256: null, snapshotUpdatedAt: null, approvedByUserId: null, approvedAt: null, updatedAt: nowIso,
  };
}

export function applyUpdatedRolePatch(
  existing: FleetSimPolicyRecord,
  patch: FleetRoleMutationInput,
  actorUserId: string | undefined,
  nowIso: string,
): FleetSimPolicyRecord {
  const nextTier = patch.roleTier ?? existing.roleTier;
  const nextStatus = patch.approvalStatus ?? existing.approvalStatus;
  return {
    ...existing,
    displayName: patch.displayName?.trim() || existing.displayName,
    roleTier: nextTier,
    approvalStatus: nextStatus,
    features: sanitizeRoleFeaturesForTier({
      simIndex: existing.simIndex, roleTier: nextTier, approvalStatus: nextStatus,
      requestedFeatures: patch.features, existingPolicy: existing, explicitAdminToggle: patch.explicitAdminToggle ?? true,
    }),
    isLocked: nextStatus === 'UNDER_REVIEW' || existing.simIndex === SOVEREIGN_MASTER_SIM_INDEX,
    lockedReason: existing.simIndex === SOVEREIGN_MASTER_SIM_INDEX ? SOVEREIGN_MASTER_LOCKED_REASON : nextStatus === 'UNDER_REVIEW' ? UNDER_REVIEW_LOCKED_REASON : null,
    approvedByUserId: nextStatus === 'APPROVED' ? actorUserId ?? existing.approvedByUserId ?? 'ADMIN' : existing.approvedByUserId,
    approvedAt: nextStatus === 'APPROVED' ? existing.approvedAt ?? nowIso : existing.approvedAt,
    updatedAt: nowIso,
  };
}

export function resolvePolicyBySimIdentifier(policies: ReadonlyMap<number, FleetSimPolicyRecord>, simIdentifier: string | number): FleetSimPolicyRecord | null {
  if (typeof simIdentifier === 'number') return policies.get(simIdentifier) ?? null;
  const raw = String(simIdentifier ?? '').trim();
  if (!raw) return null;
  if (MASTER_ALIASES_LOWER.has(raw.toLowerCase())) return policies.get(SOVEREIGN_MASTER_SIM_INDEX) ?? null;
  const parsedIdx = parseCanonicalSimIndex(raw);
  const isExplicitSimOrSmallIndex = raw.startsWith('sim-') || raw.startsWith('session-sim-') || (parsedIdx !== null && parsedIdx < 10_000);
  if (parsedIdx !== null && isExplicitSimOrSmallIndex) return policies.get(parsedIdx) ?? null;
  const digits = normalizeMsisdnDigits(raw);
  if (digits.length >= 7) {
    const targetHash = hashMsisdnSha256(digits);
    for (const p of policies.values()) if (p.msisdnHash === targetHash) return p;
  }
  for (const p of policies.values()) {
    if (p.simId === raw || p.sessionId === raw || (raw.startsWith('***') && p.maskedMsisdn === raw)) return p;
  }
  return null;
}

const toIso = (val: Date | string | null | undefined, fallback: string): string =>
  !val ? fallback : val instanceof Date ? val.toISOString() : String(val);

export function hydratePolicyRowFromPrisma(row: PrismaPolicyRowLike): FleetSimPolicyRecord {
  const nowIso = new Date().toISOString();
  return {
    simIndex: row.simIndex, simId: row.simId, sessionId: row.sessionId, msisdnHash: row.msisdnHash,
    maskedMsisdn: maskMsisdnAeg043p(row.maskedMsisdn), displayName: row.displayName, roleTier: row.roleTier, approvalStatus: row.approvalStatus,
    features: sanitizeRoleFeaturesForTier({ simIndex: row.simIndex, roleTier: row.roleTier, approvalStatus: row.approvalStatus, requestedFeatures: (row.features ?? {}) as Partial<NinaFeaturePermissions>, explicitAdminToggle: true }),
    isLocked: Boolean(row.isLocked), lockedReason: row.lockedReason ?? null, snapshotSha256: row.snapshotSha256 ?? null,
    snapshotUpdatedAt: row.snapshotUpdatedAt ? toIso(row.snapshotUpdatedAt, nowIso) : null,
    approvedByUserId: row.approvedByUserId ?? null, approvedAt: row.approvedAt ? toIso(row.approvedAt, nowIso) : null, updatedAt: toIso(row.updatedAt, nowIso),
  };
}

export function hydratePresetRowFromPrisma(row: PrismaPresetRowLike): WhatsAppFleetRolePresetDTO {
  const nowIso = new Date().toISOString();
  const tier = row.roleTier === 'SOVEREIGN_MASTER' ? 'HUNTER' : row.roleTier;
  return {
    id: row.id, name: row.name, slug: row.slug, description: row.description ?? null, roleTier: tier,
    features: sanitizeRoleFeaturesForTier({ simIndex: 1, roleTier: tier, approvalStatus: 'APPROVED', requestedFeatures: (row.features ?? {}) as Partial<NinaFeaturePermissions>, explicitAdminToggle: true }),
    isSystem: Boolean(row.isSystem), createdAt: toIso(row.createdAt, nowIso), updatedAt: toIso(row.updatedAt, nowIso),
  };
}
