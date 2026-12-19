/**
 * whatsappFleetRoles.fp.ts — Pure FP Zod validators, param parsers, and
 * AEG-043-P masked DTO builders for WhatsApp Fleet Roles & Presets API.
 * AEG-042 (<350 lines) | AEG-043-P (Masked MSISDNs) | AEG-046 (Pure FP) | AEG-047
 */

import { z } from 'zod';
import {
  FLEET_SIM_APPROVAL_STATUSES,
  FLEET_SIM_ROLE_TIERS,
  NINA_FEATURE_CATALOG,
} from '../services/whatsapp/fleet/fleetRoles.constants.js';
import {
  formatCanonicalSimId,
  isDoublePrefixedSessionId,
  maskMsisdnAeg043p,
} from '../services/whatsapp/fleet/fleetCanonicalIndex.fp.js';
import type {
  AssignableFleetSimRoleTier,
  FleetPresetCreateInput,
  FleetRoleMutationInput,
  FleetSimApprovalStatus,
  FleetSimRoleDTO,
  FleetSimRoleTier,
  NinaFeatureCatalogItem,
  WhatsAppFleetRolePresetDTO,
} from '../services/whatsapp/fleet/fleetRoles.types.js';

const CANONICAL_ROLE_PARAM_REGEX = /^(?:sim-)?(0|[1-9]\d*)$/;
const PRESET_ID_PARAM_REGEX = /^[a-zA-Z0-9._-]{1,120}$/;

const ninaFeaturePermissionsPartialSchema = z
  .object({
    COLD_INVENTORY_SCOUT: z.boolean().optional(),
    COLD_LEAD_OUTREACH: z.boolean().optional(),
    WARM_NURTURE_FOLLOWUP: z.boolean().optional(),
    VIEWING_SCHEDULER: z.boolean().optional(),
    DOCUMENT_COLLECTION: z.boolean().optional(),
    DEAL_CLOSING_NEGOTIATION: z.boolean().optional(),
    OWNER_CONTACT_UNMASK: z.boolean().optional(),
    FLEET_ADMIN_OVERRIDE: z.boolean().optional(),
  })
  .strict();

export const patchFleetSimRoleBodySchema = z
  .object({
    roleTier: z.enum(['SOVEREIGN_MASTER', 'MASTER_HELPER', 'SERVANT', 'HUNTER']).optional(),
    approvalStatus: z.enum(['PENDING', 'APPROVED', 'SUSPENDED', 'UNDER_REVIEW']).optional(),
    features: ninaFeaturePermissionsPartialSchema.optional(),
    presetId: z.string().trim().min(1).max(120).optional(),
    displayName: z.string().trim().min(1).max(120).optional(),
  })
  .strict();

export const createFleetRolePresetBodySchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    description: z.string().trim().max(240).nullable().optional(),
    roleTier: z.enum(['SOVEREIGN_MASTER', 'MASTER_HELPER', 'SERVANT', 'HUNTER']),
    features: ninaFeaturePermissionsPartialSchema.optional(),
  })
  .strict();

export type FleetRolesParseResult<T> =
  | { readonly ok: true; readonly data: T }
  | {
      readonly ok: false;
      readonly statusCode: 400 | 403;
      readonly code: string;
      readonly error: string;
    };

export interface FleetRolesOverviewPayload {
  readonly sims: FleetSimRoleDTO[];
  readonly presets: WhatsAppFleetRolePresetDTO[];
  readonly featureCatalog: readonly NinaFeatureCatalogItem[];
  readonly roleTiers: readonly FleetSimRoleTier[];
  readonly approvalStatuses: readonly FleetSimApprovalStatus[];
}

export interface FleetRoleSocketUpdatePayload {
  readonly sim: FleetSimRoleDTO;
  readonly simIndex: number;
  readonly simId: string;
  readonly maskedMsisdn: string;
  readonly updatedAt: string;
}

export interface FleetPresetsSocketUpdatePayload {
  readonly presets: WhatsAppFleetRolePresetDTO[];
  readonly updatedAt: string;
}

function formatZodErrorMessage(issues: readonly z.ZodIssue[]): string {
  return issues
    .map((issue) => {
      const pathLabel = issue.path.length > 0 ? `${issue.path.join('.')}: ` : '';
      return `${pathLabel}${issue.message}`;
    })
    .join('; ');
}

export function parseFleetSimIndexParam(
  raw: unknown,
): FleetRolesParseResult<{ readonly simIndex: number; readonly simId: string }> {
  const trimmed = typeof raw === 'number' ? String(raw) : typeof raw === 'string' ? raw.trim() : '';
  if (!trimmed) {
    return {
      ok: false,
      statusCode: 400,
      code: 'INVALID_SIM_INDEX',
      error: 'simIndex parameter is required (expected 0..N or sim-0..N).',
    };
  }
  if (isDoublePrefixedSessionId(trimmed)) {
    return {
      ok: false,
      statusCode: 400,
      code: 'DOUBLE_PREFIX_FORBIDDEN',
      error: 'Double-prefixed session-session-* identifier is forbidden.',
    };
  }
  const match = trimmed.match(CANONICAL_ROLE_PARAM_REGEX);
  if (!match) {
    return {
      ok: false,
      statusCode: 400,
      code: 'INVALID_SIM_INDEX',
      error: `Invalid simIndex "${trimmed}". Expected 0..N or sim-0..N.`,
    };
  }
  const simIndex = Number(match[1]);
  return {
    ok: true,
    data: {
      simIndex,
      simId: formatCanonicalSimId(simIndex),
    },
  };
}

export function parsePresetIdParam(raw: unknown): FleetRolesParseResult<string> {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  if (!trimmed || !PRESET_ID_PARAM_REGEX.test(trimmed)) {
    return {
      ok: false,
      statusCode: 400,
      code: 'INVALID_PRESET_ID',
      error: 'Valid presetId parameter is required.',
    };
  }
  return { ok: true, data: trimmed };
}

export function parsePatchFleetSimRoleBody(
  body: unknown,
): FleetRolesParseResult<FleetRoleMutationInput> {
  if (body === null || body === undefined || typeof body !== 'object' || Array.isArray(body)) {
    return {
      ok: false,
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      error: 'Request body must be a JSON object.',
    };
  }
  const parsed = patchFleetSimRoleBodySchema.safeParse(body);
  if (!parsed.success) {
    return {
      ok: false,
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      error: formatZodErrorMessage(parsed.error.issues),
    };
  }
  return {
    ok: true,
    data: {
      ...parsed.data,
      explicitAdminToggle: true,
    },
  };
}

export function parseCreateFleetRolePresetBody(
  body: unknown,
): FleetRolesParseResult<FleetPresetCreateInput> {
  if (body === null || body === undefined || typeof body !== 'object' || Array.isArray(body)) {
    return {
      ok: false,
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      error: 'Request body must be a JSON object.',
    };
  }
  const parsed = createFleetRolePresetBodySchema.safeParse(body);
  if (!parsed.success) {
    return {
      ok: false,
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      error: formatZodErrorMessage(parsed.error.issues),
    };
  }
  if (parsed.data.roleTier === 'SOVEREIGN_MASTER') {
    return {
      ok: false,
      statusCode: 403,
      code: 'SOVEREIGN_MASTER_RESERVED_FOR_SIM_0',
      error: 'Presets cannot target SOVEREIGN_MASTER.',
    };
  }
  const roleTier: AssignableFleetSimRoleTier = parsed.data.roleTier;
  return {
    ok: true,
    data: {
      name: parsed.data.name,
      description: parsed.data.description ?? null,
      roleTier,
      features: parsed.data.features,
    },
  };
}

export function sanitizeFleetSimRoleDtoAeg043p(role: FleetSimRoleDTO): FleetSimRoleDTO {
  return {
    ...role,
    maskedMsisdn: maskMsisdnAeg043p(role.maskedMsisdn),
  };
}

export function buildFleetRolesOverviewPayload(params: {
  readonly sims: readonly FleetSimRoleDTO[];
  readonly presets: readonly WhatsAppFleetRolePresetDTO[];
}): FleetRolesOverviewPayload {
  return {
    sims: params.sims.map(sanitizeFleetSimRoleDtoAeg043p),
    presets: [...params.presets],
    featureCatalog: NINA_FEATURE_CATALOG,
    roleTiers: FLEET_SIM_ROLE_TIERS,
    approvalStatuses: FLEET_SIM_APPROVAL_STATUSES,
  };
}

export function buildRoleUpdateSocketPayload(
  role: FleetSimRoleDTO,
): FleetRoleSocketUpdatePayload {
  const safeRole = sanitizeFleetSimRoleDtoAeg043p(role);
  return {
    sim: safeRole,
    simIndex: safeRole.simIndex,
    simId: safeRole.simId,
    maskedMsisdn: safeRole.maskedMsisdn,
    updatedAt: safeRole.updatedAt,
  };
}

export function buildPresetsUpdateSocketPayload(
  presets: readonly WhatsAppFleetRolePresetDTO[],
  nowIso: string = new Date().toISOString(),
): FleetPresetsSocketUpdatePayload {
  return {
    presets: [...presets],
    updatedAt: nowIso,
  };
}

export function resolveActorUserId(user?: { readonly id?: string; readonly email?: string }): string | undefined {
  return user?.id || user?.email || undefined;
}
