/**
 * @file server/services/ontology/actorHydration.fp.ts
 * @description Pure functional overlay & AEG-043-P privacy masking helpers for Prisma-hydrated
 *   EmployeeProfile / RoleAssignment actors and mobility audit history.
 * @governance AEG-042 (< 350 lines), AEG-043-P (Privacy Masking), AEG-046 (Pure FP), AEG-047 (Strict TypeScript)
 */

import type {
  OntologyEdge,
  OntologyNode,
  RupTriadResponse,
} from '../../../shared/contracts/ontologyRelation.contract.js';
import type { RankTier } from './actorRankMobility.fp.js';

export type MobilityActionKind = 'PROMOTE_ACTOR' | 'DEMOTE_ACTOR' | 'TRANSFER_ACTOR';

export interface HydratedActorRecord {
  readonly personaCode: string;
  readonly tierLevel: number;
  readonly stationedAtObjectId: string;
  readonly departmentCode?: string;
  readonly roleName?: string;
  readonly floorNumber?: number;
  readonly workforceType?: 'HUMAN' | 'AI';
  readonly seatStatus?: string;
}

export interface RawMobilityAuditEntry {
  readonly auditId: string;
  readonly employeeId: string;
  readonly action: MobilityActionKind;
  readonly sourceTier: RankTier;
  readonly targetTier: RankTier;
  readonly sourceObjectId: string;
  readonly targetObjectId: string;
  readonly performedBy?: string;
  readonly timestamp: string;
  readonly meta?: Record<string, unknown>;
}

export interface MaskedMobilityAuditEntry {
  readonly auditId: string;
  readonly employeeId: string;
  readonly action: MobilityActionKind;
  readonly sourceTier: RankTier;
  readonly targetTier: RankTier;
  readonly sourceObjectId: string;
  readonly targetObjectId: string;
  readonly performedBy: string;
  readonly timestamp: string;
  readonly meta?: Record<string, unknown>;
}

const AEG_043_P_MASK = '***MASKED(AEG-043-P)***';

const SENSITIVE_AEG_043_P_FIELDS = new Set([
  'doorNumber',
  'plotNumber',
  'sdNumber',
  'municipalityNo',
  'dewaPremiseNo',
  'ownerPhone',
  'ownerEmail',
  'primaryPhoneE164',
  'whatsappPhoneE164',
  'emiratesId',
  'personalPhone',
  'personalEmail',
]);

export function tierLevelToRankTier(tierLevel: number): RankTier {
  if (tierLevel <= 2) return 'DIRECTOR';
  if (tierLevel === 3) return 'MANAGER';
  if (tierLevel === 4) return 'AMGR';
  return 'SUPERVISOR';
}

export function maskAeg043pRecord<T extends Record<string, unknown>>(payload: T): T {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(payload)) {
    if (SENSITIVE_AEG_043_P_FIELDS.has(key) && value !== undefined && value !== null) {
      out[key] = AEG_043_P_MASK;
    } else if (value && typeof value === 'object' && !Array.isArray(value)) {
      out[key] = maskAeg043pRecord(value as Record<string, unknown>);
    } else {
      out[key] = value;
    }
  }
  return out as T;
}

export function formatMaskedMobilityAuditEntry(
  entry: RawMobilityAuditEntry,
): MaskedMobilityAuditEntry {
  const maskedMeta = entry.meta ? maskAeg043pRecord(entry.meta) : undefined;
  return {
    auditId: entry.auditId,
    employeeId: entry.employeeId,
    action: entry.action,
    sourceTier: entry.sourceTier,
    targetTier: entry.targetTier,
    sourceObjectId: entry.sourceObjectId,
    targetObjectId: entry.targetObjectId,
    performedBy: entry.performedBy ? entry.performedBy : 'SYSTEM_SOVEREIGN',
    timestamp: entry.timestamp,
    ...(maskedMeta ? { meta: maskedMeta } : {}),
  };
}

export function hydrateActorNodesOverlay(
  baseNodes: readonly OntologyNode[],
  dbRecords: readonly HydratedActorRecord[],
): OntologyNode[] {
  if (dbRecords.length === 0) {
    return [...baseNodes];
  }

  const byCode = new Map<string, HydratedActorRecord>();
  for (const rec of dbRecords) {
    byCode.set(rec.personaCode, rec);
  }

  const seenCodes = new Set<string>();
  const overlaid = baseNodes.map((node) => {
    const metaPersona = typeof node.meta?.personaCode === 'string' ? node.meta.personaCode : undefined;
    const match = byCode.get(node.id) ?? (metaPersona ? byCode.get(metaPersona) : undefined);
    if (!match) {
      return node;
    }
    seenCodes.add(match.personaCode);
    const rankTier = tierLevelToRankTier(match.tierLevel);
    const nextMeta = maskAeg043pRecord({
      ...(node.meta ?? {}),
      rankTier,
      stationedAtObjectId: match.stationedAtObjectId,
      hydratedFromPrisma: true,
    });
    return {
      ...node,
      tierLevel: match.tierLevel,
      subtitle: `${match.stationedAtObjectId} · ${rankTier} · Tier ${match.tierLevel}`,
      isVacant: false,
      meta: nextMeta,
    };
  });

  for (const rec of dbRecords) {
    if (seenCodes.has(rec.personaCode)) continue;
    const rankTier = tierLevelToRankTier(rec.tierLevel);
    overlaid.push({
      id: rec.personaCode,
      kind: 'ACTOR',
      domain: 'EMPLOYEES',
      branchScope: rec.workforceType === 'AI' ? 'AICC_SANCTUM' : 'THE_HUB',
      tierLevel: rec.tierLevel,
      label: rec.roleName ? `${rec.personaCode} (${rec.roleName})` : rec.personaCode,
      subtitle: `${rec.stationedAtObjectId} · ${rankTier} · Tier ${rec.tierLevel}`,
      isVacant: false,
      meta: maskAeg043pRecord({
        personaCode: rec.personaCode,
        rankTier,
        stationedAtObjectId: rec.stationedAtObjectId,
        workforceType: rec.workforceType ?? 'HUMAN',
        seatStatus: rec.seatStatus ?? 'ACTIVE',
        hydratedFromPrisma: true,
      }),
    });
  }

  return overlaid;
}

export function hydrateActorRelationEdges(
  nodeId: string,
  baseTriad: RupTriadResponse,
  dbRecords: readonly HydratedActorRecord[],
): RupTriadResponse {
  const match = dbRecords.find((r) => r.personaCode === nodeId);
  if (!match) {
    return baseTriad;
  }

  const stationEdge: OntologyEdge = {
    id: `edge-hydrated-${nodeId}-${match.stationedAtObjectId}`,
    source: nodeId,
    target: match.stationedAtObjectId,
    sourceKind: 'ACTOR',
    targetKind: 'OBJECT',
    verb: 'REPORTS_TO',
  };

  const filteredEdges = baseTriad.edges.filter(
    (e) => !(e.source === nodeId && e.verb === 'REPORTS_TO'),
  );

  return {
    ...baseTriad,
    edges: [stationEdge, ...filteredEdges],
  };
}
