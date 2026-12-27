/**
 * fleetRoles.constants.ts — Single Source of Truth for White Caves WhatsApp
 * Fleet Role Tiers, 8 Nina Campaign Feature Switches, canonical sim-0..N rules,
 * reserved identities, and system presets.
 * AEG-042 (<350 lines, 12-Way Constants) | Zero hardcoded values
 */

import type {
  FleetPresetSeedDefinition,
  FleetSimApprovalStatus,
  FleetSimRoleTier,
  NinaCampaignFeature,
  NinaFeatureCatalogItem,
  NinaFeaturePermissions,
} from './fleetRoles.types.js';
import { FLEET_MASTER_DISK_SESSION_ID, FLEET_MASTER_PHONE_DIGITS, FLEET_MASTER_SESSION_ID } from '../fleet.constants.js';

export const FLEET_SIM_ROLE_TIERS: readonly FleetSimRoleTier[] = [
  'SOVEREIGN_MASTER',
  'MASTER_HELPER',
  'SERVANT',
  'HUNTER',
] as const;

/**
 * 1.1.8.1.1.1419.1 — Linda's WhatsApp Fleet Role Pool Sequence Index SSOT
 * 1.1.8.1.1.1419.1.1 — MASTER pool (e.g. sim-0 = 1.1.8.1.1.1419.1.1.1)
 * 1.1.8.1.1.1419.1.2 — HUNTER pool (e.g. sim-1 = 1.1.8.1.1.1419.1.2.1)
 * 1.1.8.1.1.1419.1.3 — EMPLOYEE pool (e.g. first employee SIM = 1.1.8.1.1.1419.1.3.1)
 */
export const FLEET_ROLE_POOL_SEQUENCE_INDEX = {
  ROOT: '1.1.8.1.1.1419.1',
  MASTER: '1.1.8.1.1.1419.1.1',
  HUNTER: '1.1.8.1.1.1419.1.2',
  EMPLOYEE: '1.1.8.1.1.1419.1.3',
} as const;

export const FLEET_SIM_APPROVAL_STATUSES: readonly FleetSimApprovalStatus[] = [
  'PENDING',
  'APPROVED',
  'SUSPENDED',
  'UNDER_REVIEW',
] as const;

export const NINA_CAMPAIGN_FEATURES: readonly NinaCampaignFeature[] = [
  'COLD_INVENTORY_SCOUT',
  'COLD_LEAD_OUTREACH',
  'WARM_NURTURE_FOLLOWUP',
  'VIEWING_SCHEDULER',
  'DOCUMENT_COLLECTION',
  'DEAL_CLOSING_NEGOTIATION',
  'OWNER_CONTACT_UNMASK',
  'FLEET_ADMIN_OVERRIDE',
] as const;

export const NINA_FEATURE_CATALOG: readonly NinaFeatureCatalogItem[] = [
  {
    key: 'COLD_INVENTORY_SCOUT',
    label: 'Cold Inventory Scout',
    description: 'Discover available landlord units via outbound discovery messages.',
    sensitive: false,
  },
  {
    key: 'COLD_LEAD_OUTREACH',
    label: 'Cold Lead Outreach',
    description: 'Initiate paced cold outreach to verified prospect/owner lists.',
    sensitive: false,
  },
  {
    key: 'WARM_NURTURE_FOLLOWUP',
    label: 'Warm Nurture Follow-up',
    description: 'Send inbound replies, off-hours drain, and warm follow-ups.',
    sensitive: false,
  },
  {
    key: 'VIEWING_SCHEDULER',
    label: 'Viewing Scheduler',
    description: 'Coordinate property viewing appointments with landlords and clients.',
    sensitive: false,
  },
  {
    key: 'DOCUMENT_COLLECTION',
    label: 'Document Collection',
    description: 'Request and receive Ejari, Title Deed, and KYC documents.',
    sensitive: true,
  },
  {
    key: 'DEAL_CLOSING_NEGOTIATION',
    label: 'Deal Closing Negotiation',
    description: 'Handle price/terms negotiation and Stage-2+ closing messages.',
    sensitive: true,
  },
  {
    key: 'OWNER_CONTACT_UNMASK',
    label: 'Owner Contact Unmask',
    description: 'Access unmasked landlord/owner contact details (AEG-043-P gated).',
    sensitive: true,
  },
  {
    key: 'FLEET_ADMIN_OVERRIDE',
    label: 'Fleet Admin Override',
    description: 'Sovereign fleet override authority (locked exclusively to sim-0).',
    sensitive: true,
  },
] as const;

export const SOVEREIGN_MASTER_SIM_INDEX = 0 as const;
export const SOVEREIGN_MASTER_SIM_ID = 'sim-0' as const;
export const SOVEREIGN_MASTER_SESSION_ID = FLEET_MASTER_SESSION_ID;
export const SOVEREIGN_MASTER_DIGITS = FLEET_MASTER_PHONE_DIGITS;
export const SOVEREIGN_MASTER_PHONE_E164 = '+971505760056' as const;
export const SOVEREIGN_MASTER_DISPLAY_NAME = 'Primary Master Closer — Arslan Malik (MD)' as const;
export const SOVEREIGN_MASTER_LOCKED_REASON = 'SOVEREIGN_MASTER_PERMANENT_LOCK' as const;

export const UNDER_REVIEW_RESERVED_DIGITS: readonly string[] = [] as const;
export const UNDER_REVIEW_LOCKED_REASON = 'UNDER_REVIEW_READ_ONLY_ISOLATION' as const;

export const CANONICAL_AUTH_ROOT_DIR = '.wwebjs_auth' as const;
export const CANONICAL_BACKUPS_ROOT_DIR = '.wwebjs_auth_backups' as const;
export const QUARANTINE_SUBDIR_NAME = '.quarantine' as const;
export const RETIRED_DOUBLE_PREFIX_DIR = '.retired-double-prefix' as const;

export const CANONICAL_SIM_ID_PREFIX = 'sim-' as const;
export const CANONICAL_SESSION_ID_PREFIX = 'session-' as const;
export const CANONICAL_SESSION_SIM_PREFIX = 'session-sim-' as const;

export const CANONICAL_SIM_ID_REGEX = /^sim-(0|[1-9]\d*)$/;
export const CANONICAL_SESSION_ID_REGEX = /^session-sim-(0|[1-9]\d*)$/;
export const DOUBLE_PREFIX_REGEX = /^session-session-/i;

export const MASKED_MSISDN_FALLBACK = '***0000' as const;
export const MASKED_MSISDN_PREFIX = '***' as const;

export const DUPLICATE_SIM03_REPLACEMENT_PHONE = '+971505110636' as const;
export const DUPLICATE_SIM03_REPLACEMENT_SESSION = 'session-971505110636' as const;

export const MASTER_ALIASES_LOWER = new Set<string>([
  'master',
  FLEET_MASTER_SESSION_ID,
  'primary',
  'session-primary',
  'sim-0',
  'sim-01-master',
  FLEET_MASTER_DISK_SESSION_ID,
  FLEET_MASTER_PHONE_DIGITS,
  '+971505760056',
  '***0056',
  'session-***0056',
]);

export const ALL_FALSE_NINA_FEATURES: Readonly<NinaFeaturePermissions> = {
  COLD_INVENTORY_SCOUT: false,
  COLD_LEAD_OUTREACH: false,
  WARM_NURTURE_FOLLOWUP: false,
  VIEWING_SCHEDULER: false,
  DOCUMENT_COLLECTION: false,
  DEAL_CLOSING_NEGOTIATION: false,
  OWNER_CONTACT_UNMASK: false,
  FLEET_ADMIN_OVERRIDE: false,
};

export const ALL_TRUE_NINA_FEATURES: Readonly<NinaFeaturePermissions> = {
  COLD_INVENTORY_SCOUT: true,
  COLD_LEAD_OUTREACH: true,
  WARM_NURTURE_FOLLOWUP: true,
  VIEWING_SCHEDULER: true,
  DOCUMENT_COLLECTION: true,
  DEAL_CLOSING_NEGOTIATION: true,
  OWNER_CONTACT_UNMASK: true,
  FLEET_ADMIN_OVERRIDE: true,
};

export const DEFAULT_FEATURES_BY_TIER: Readonly<Record<FleetSimRoleTier, Readonly<NinaFeaturePermissions>>> = {
  SOVEREIGN_MASTER: ALL_TRUE_NINA_FEATURES,
  MASTER_HELPER: {
    COLD_INVENTORY_SCOUT: false,
    COLD_LEAD_OUTREACH: false,
    WARM_NURTURE_FOLLOWUP: true,
    VIEWING_SCHEDULER: true,
    DOCUMENT_COLLECTION: true,
    DEAL_CLOSING_NEGOTIATION: true,
    OWNER_CONTACT_UNMASK: true,
    FLEET_ADMIN_OVERRIDE: false,
  },
  SERVANT: {
    COLD_INVENTORY_SCOUT: true,
    COLD_LEAD_OUTREACH: true,
    WARM_NURTURE_FOLLOWUP: true,
    VIEWING_SCHEDULER: true,
    DOCUMENT_COLLECTION: false,
    DEAL_CLOSING_NEGOTIATION: false,
    OWNER_CONTACT_UNMASK: false,
    FLEET_ADMIN_OVERRIDE: false,
  },
  HUNTER: {
    COLD_INVENTORY_SCOUT: true,
    COLD_LEAD_OUTREACH: true,
    WARM_NURTURE_FOLLOWUP: false,
    VIEWING_SCHEDULER: false,
    DOCUMENT_COLLECTION: false,
    DEAL_CLOSING_NEGOTIATION: false,
    OWNER_CONTACT_UNMASK: false,
    FLEET_ADMIN_OVERRIDE: false,
  },
};

export const SYSTEM_ROLE_PRESETS: readonly FleetPresetSeedDefinition[] = [
  {
    name: 'Sovereign Helper Standard',
    slug: 'sovereign-helper-standard',
    description: 'Secondary helper lines assisting Primary Master follow-ups, viewings, docs, and closing.',
    roleTier: 'MASTER_HELPER',
    features: { ...DEFAULT_FEATURES_BY_TIER.MASTER_HELPER },
    isSystem: true,
  },
  {
    name: 'Staff Servant Standard',
    slug: 'staff-servant-standard',
    description: 'Internal staff operational campaign lines with owner contact masked by default.',
    roleTier: 'SERVANT',
    features: { ...DEFAULT_FEATURES_BY_TIER.SERVANT },
    isSystem: true,
  },
  {
    name: 'Staff Servant + Owner Unmask',
    slug: 'staff-servant-owner-unmask',
    description: 'Internal staff campaign lines explicitly granted OWNER_CONTACT_UNMASK by Admin.',
    roleTier: 'SERVANT',
    features: {
      ...DEFAULT_FEATURES_BY_TIER.SERVANT,
      OWNER_CONTACT_UNMASK: true,
    },
    isSystem: true,
  },
  {
    name: 'External Hunter Scoped',
    slug: 'external-hunter-scoped',
    description: 'External/freelance hunter lines strictly scoped to cold inventory & outreach (owner masked).',
    roleTier: 'HUNTER',
    features: { ...DEFAULT_FEATURES_BY_TIER.HUNTER },
    isSystem: true,
  },
] as const;

export const FLEET_INDEX_ERROR_CODES = {
  DOUBLE_PREFIX_FORBIDDEN: 'DOUBLE_PREFIX_FORBIDDEN',
  INVALID_SIM_INDEX: 'INVALID_SIM_INDEX',
  INVALID_SESSION_ID: 'INVALID_SESSION_ID',
} as const;
