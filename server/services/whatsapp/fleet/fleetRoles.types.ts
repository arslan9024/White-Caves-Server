/**
 * fleetRoles.types.ts — Canonical types & fail-closed DTO contracts for
 * White Caves WhatsApp Fleet Roles, Nina Permissions, and sim-0..N indexing.
 * AEG-042 (<350 lines, 12-Way Types) | AEG-043-P (Masked MSISDNs) | AEG-051
 */

export type FleetSimRoleTier =
  | 'SOVEREIGN_MASTER'
  | 'MASTER_HELPER'
  | 'SERVANT'
  | 'HUNTER';

export type FleetSimApprovalStatus =
  | 'PENDING'
  | 'APPROVED'
  | 'SUSPENDED'
  | 'UNDER_REVIEW';

export type NinaCampaignFeature =
  | 'COLD_INVENTORY_SCOUT'
  | 'COLD_LEAD_OUTREACH'
  | 'WARM_NURTURE_FOLLOWUP'
  | 'VIEWING_SCHEDULER'
  | 'DOCUMENT_COLLECTION'
  | 'DEAL_CLOSING_NEGOTIATION'
  | 'OWNER_CONTACT_UNMASK'
  | 'FLEET_ADMIN_OVERRIDE';

export type NinaFeaturePermissions = Record<NinaCampaignFeature, boolean>;

export interface NinaFeatureCatalogItem {
  readonly key: NinaCampaignFeature;
  readonly label: string;
  readonly description: string;
  readonly sensitive: boolean;
}

export interface FleetSimPolicyRecord {
  simIndex: number;
  simId: string;
  sessionId: string;
  msisdnHash: string;
  maskedMsisdn: string;
  displayName: string;
  roleTier: FleetSimRoleTier;
  approvalStatus: FleetSimApprovalStatus;
  features: NinaFeaturePermissions;
  isLocked: boolean;
  lockedReason: string | null;
  snapshotSha256: string | null;
  snapshotUpdatedAt: string | null;
  approvedByUserId: string | null;
  approvedAt: string | null;
  updatedAt: string;
}

export interface FleetSimRoleDTO {
  simIndex: number;
  simId: string;
  sessionId: string;
  maskedMsisdn: string;
  displayName: string;
  roleTier: FleetSimRoleTier;
  approvalStatus: FleetSimApprovalStatus;
  features: NinaFeaturePermissions;
  isLocked: boolean;
  lockedReason: string | null;
  disabledFeatures: NinaCampaignFeature[];
  snapshotSha256: string | null;
  snapshotUpdatedAt: string | null;
  approvedAt: string | null;
  updatedAt: string;
}

export type AssignableFleetSimRoleTier = Exclude<FleetSimRoleTier, 'SOVEREIGN_MASTER'>;

export interface WhatsAppFleetRolePresetDTO {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  roleTier: AssignableFleetSimRoleTier;
  features: NinaFeaturePermissions;
  isSystem: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface FleetPresetSeedDefinition {
  readonly name: string;
  readonly slug: string;
  readonly description: string;
  readonly roleTier: AssignableFleetSimRoleTier;
  readonly features: NinaFeaturePermissions;
  readonly isSystem: true;
}

export interface FleetRoleMutationInput {
  roleTier?: FleetSimRoleTier;
  approvalStatus?: FleetSimApprovalStatus;
  features?: Partial<NinaFeaturePermissions>;
  presetId?: string;
  displayName?: string;
  explicitAdminToggle?: boolean;
  msisdnChanged?: boolean;
  deleteRequested?: boolean;
}

export interface FleetPresetCreateInput {
  name: string;
  description?: string | null;
  roleTier: AssignableFleetSimRoleTier;
  features?: Partial<NinaFeaturePermissions>;
}

export interface CanonicalSimAuthPaths {
  readonly simIndex: number;
  readonly simId: string;
  readonly sessionId: string;
  readonly localAuthClientId: string;
  readonly authDir: string;
  readonly archiveFileName: string;
  readonly archivePath: string;
  readonly sha256FileName: string;
  readonly sha256Path: string;
  readonly quarantineDir: string;
  readonly quarantineArchivePath: string;
  readonly quarantineSha256Path: string;
  readonly quarantineMetaPath: string;
}

export interface LegacyMigrationAccountInput {
  readonly id?: string;
  readonly phoneNumber?: string;
  readonly sessionId?: string;
  readonly displayName?: string;
  readonly role?: string;
  readonly simTier?: string;
  readonly status?: string;
  readonly underReview?: boolean;
}

export type LegacyMigrationFsAction =
  | 'MOVE_DIR'
  | 'SKIP_EXISTS'
  | 'SKIP_UNDER_REVIEW'
  | 'RETIRE_DOUBLE_PREFIX'
  | 'NO_SOURCE_DIR';

export interface LegacyMigrationPlanItem {
  readonly simIndex: number | null;
  readonly simId: string | null;
  readonly sessionId: string | null;
  readonly sourceDirName: string | null;
  readonly targetDirName: string | null;
  readonly msisdnHash: string | null;
  readonly maskedMsisdn: string;
  readonly displayName: string;
  readonly roleTier: FleetSimRoleTier | null;
  readonly approvalStatus: FleetSimApprovalStatus | null;
  readonly isLocked: boolean;
  readonly lockedReason: string | null;
  readonly fsAction: LegacyMigrationFsAction;
  readonly policy: FleetSimPolicyRecord | null;
}

export interface LegacyMigrationPlan {
  readonly items: readonly LegacyMigrationPlanItem[];
  readonly policies: readonly FleetSimPolicyRecord[];
  readonly retiredDoublePrefixed: readonly string[];
  readonly preservedUnderReview: readonly string[];
}

export interface LegacyMigrationFsAdapter {
  existsSync(targetPath: string): boolean;
  readdirSync(dirPath: string): string[];
  isDirectorySync(targetPath: string): boolean;
  mkdirSync(dirPath: string): void;
  renameSync(srcPath: string, destPath: string): void;
}

export interface LegacyMigrationExecutionResult {
  readonly dryRun: boolean;
  readonly plan: LegacyMigrationPlan;
  readonly movedDirs: readonly string[];
  readonly retiredDirs: readonly string[];
  readonly skippedDirs: readonly string[];
}
