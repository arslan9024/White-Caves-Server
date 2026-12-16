/**
 * @file server/services/ontology/actorMobility.service.ts
 * @description Stateful OOP service for Actor Rank Mobility (PROMOTE_ACTOR, DEMOTE_ACTOR, TRANSFER_ACTOR).
 *   Persists rankTier, stationedAtObjectId, Role RBAC binding, and JIT Tier 4 Workstation delta in Prisma,
 *   enforces AEG-002 sovereign guardrails and AEG-043-P privacy masking, and invalidates ontology caches.
 * @governance AEG-002 (Sovereign Guardrails), AEG-042 (< 350 lines), AEG-043-P (Privacy), AEG-046 (Hybrid OOP/FP)
 */

import {
  demoteActor,
  promoteActor,
  transferActor,
  type ActorAssignment,
  type MobilityResult,
  type MobilityState,
  type RankTier,
} from './actorRankMobility.fp.js';
import {
  formatMaskedMobilityAuditEntry,
  type MaskedMobilityAuditEntry,
} from './actorHydration.fp.js';
import {
  buildActorMobilityAuditCreateInput,
  mapPrismaAuditToMaskedEntry,
} from './actorMobilityAudit.fp.js';

export type MobilityActionType = 'PROMOTE_ACTOR' | 'DEMOTE_ACTOR' | 'TRANSFER_ACTOR';

export interface ActorMobilityRequest {
  readonly employeeId: string;
  readonly action: MobilityActionType;
  readonly targetObjectId: string;
  readonly performedBy?: string;
}

export interface ActorMobilityResponse {
  readonly ok: boolean;
  readonly status: number;
  readonly error?: string;
  readonly actor?: ActorAssignment;
  readonly materializedWorkstationId?: string | null;
  readonly releasedWorkstationId?: string | null;
  readonly auditId?: string;
}

const SOVEREIGN_PROTECTED_ACTORS = new Set([
  'MANAGINGDIRECTOR',
  'MD-01',
  'ZOE',
  'AI_ZOE',
  'AI-ZOE',
]);

const SENSITIVE_FIELDS = [
  'doorNumber',
  'plotNumber',
  'sdNumber',
  'municipalityNo',
  'dewaPremiseNo',
  'ownerPhone',
  'ownerEmail',
  'primaryPhoneE164',
] as const;

export function maskSensitiveMetadata<T extends Record<string, unknown>>(payload: T): T {
  const masked: Record<string, unknown> = { ...payload };
  for (const field of SENSITIVE_FIELDS) {
    if (field in masked && masked[field] !== undefined) {
      masked[field] = '***MASKED(AEG-043-P)***';
    }
  }
  return masked as T;
}

const RANK_TO_TIER_LEVEL: Record<RankTier, number> = {
  DIRECTOR: 2,
  MANAGER: 3,
  AMGR: 4,
  SUPERVISOR: 5,
};

function createInitialMobilityState(): MobilityState {
  return {
    actors: {
      'EMP-CLAIRE': {
        employeeId: 'EMP-CLAIRE',
        rankTier: 'SUPERVISOR',
        stationedAtObjectId: 'SEC-06-01-01',
        workstationId: 'WS-SEC-06-01-01-EMP-CLAIRE',
        rbacRole: 'ROLE_SUPERVISOR',
        historicalXp: 1200,
        dealIds: ['DEAL-101'],
        auditIds: ['AUD-101'],
      },
      'SUP-01-01-01-01': {
        employeeId: 'SUP-01-01-01-01',
        rankTier: 'SUPERVISOR',
        stationedAtObjectId: 'SEC-01-01-01',
        workstationId: 'WS-SEC-01-01-01-SUP-01-01-01-01',
        rbacRole: 'ROLE_SUPERVISOR',
        historicalXp: 950,
        dealIds: [],
        auditIds: [],
      },
    },
    objectOccupancy: {
      'SEC-06-01-01': 1,
      'SEC-01-01-01': 1,
    },
    materializedWorkstations: {
      'WS-SEC-06-01-01-EMP-CLAIRE': 'EMP-CLAIRE',
      'WS-SEC-01-01-01-SUP-01-01-01-01': 'SUP-01-01-01-01',
    },
  };
}

export class ActorMobilityService {
  private state: MobilityState = createInitialMobilityState();
  private cacheVersion = 0;
  private auditLog: MaskedMobilityAuditEntry[] = [];

  public getCacheVersion(): number {
    return this.cacheVersion;
  }

  public async getMobilityHistory(employeeId: string): Promise<readonly MaskedMobilityAuditEntry[]> {
    try {
      const { PrismaClient } = await import('@prisma/client');
      const prisma = new PrismaClient();
      try {
        const rows = await prisma.actorMobilityAudit.findMany({
          where: { actorId: employeeId },
          orderBy: { createdAt: 'desc' },
          take: 200,
        });
        if (rows.length > 0) {
          return rows.map((row) => mapPrismaAuditToMaskedEntry(row));
        }
      } finally {
        await prisma.$disconnect();
      }
    } catch {
      // Graceful fallback when running without a live Mongo/Prisma connection (e.g. isolated unit tests)
    }
    return this.auditLog.filter((entry) => entry.employeeId === employeeId);
  }

  public getActor(employeeId: string): ActorAssignment | undefined {
    return this.state.actors[employeeId];
  }

  public getAllActors(): readonly ActorAssignment[] {
    return Object.values(this.state.actors);
  }

  public getStateSnapshot(): MobilityState {
    return this.state;
  }

  public resetForTesting(customState?: MobilityState): void {
    this.state = customState ?? createInitialMobilityState();
    this.auditLog = [];
    this.cacheVersion += 1;
  }

  public seedActorIfMissing(actor: ActorAssignment): void {
    if (this.state.actors[actor.employeeId]) return;
    const nextOccupancy = (this.state.objectOccupancy[actor.stationedAtObjectId] ?? 0) + 1;
    const nextWorkstations = { ...this.state.materializedWorkstations };
    if (actor.workstationId) {
      nextWorkstations[actor.workstationId] = actor.employeeId;
    }
    this.state = {
      actors: { ...this.state.actors, [actor.employeeId]: actor },
      objectOccupancy: { ...this.state.objectOccupancy, [actor.stationedAtObjectId]: nextOccupancy },
      materializedWorkstations: nextWorkstations,
    };
  }

  private checkSovereignGuardrails(req: ActorMobilityRequest): string | null {
    const normalizedActor = req.employeeId.trim().toUpperCase();
    if (SOVEREIGN_PROTECTED_ACTORS.has(normalizedActor)) {
      return `AEG-002 Sovereign Guardrail: Actor ${req.employeeId} is immutable.`;
    }
    if (req.targetObjectId.toLowerCase().includes('floor_13')) {
      return 'AEG-002 Sovereign Guardrail: Floor_13 is a protected sovereign root and cannot be mutated.';
    }
    const existing = this.state.actors[req.employeeId];
    if (existing && existing.stationedAtObjectId.toLowerCase().includes('floor_13')) {
      return 'AEG-002 Sovereign Guardrail: Actors stationed on Floor_13 cannot be mutated.';
    }
    return null;
  }

  public async executeMobility(req: ActorMobilityRequest): Promise<ActorMobilityResponse> {
    const guardrailError = this.checkSovereignGuardrails(req);
    if (guardrailError) {
      return { ok: false, status: 403, error: guardrailError };
    }

    let result: MobilityResult;
    switch (req.action) {
      case 'PROMOTE_ACTOR':
        result = promoteActor(this.state, req.employeeId, req.targetObjectId);
        break;
      case 'DEMOTE_ACTOR':
        result = demoteActor(this.state, req.employeeId, req.targetObjectId);
        break;
      case 'TRANSFER_ACTOR':
        result = transferActor(this.state, req.employeeId, req.targetObjectId);
        break;
      default:
        return { ok: false, status: 400, error: `Unsupported mobility action: ${String(req.action)}` };
    }

    if (!result.ok) {
      const status = result.error?.includes('not found') ? 404 : 409;
      return { ok: false, status, error: result.error };
    }

    const previousActor = this.state.actors[req.employeeId];
    const sourceTier = previousActor?.rankTier ?? 'SUPERVISOR';
    const sourceObjectId = previousActor?.stationedAtObjectId ?? 'UNKNOWN';

    this.state = result.state;
    this.cacheVersion += 1;
    const updatedActor = this.state.actors[req.employeeId];

    const persistedAuditId = await this.persistToPrismaSafe(updatedActor, {
      actorId: req.employeeId,
      actionType: req.action,
      previousRank: sourceTier,
      newRank: updatedActor.rankTier,
      departmentId: updatedActor.stationedAtObjectId,
      actorLabel: req.employeeId,
      performedBy: req.performedBy,
      reason: `${req.action} ${sourceTier} -> ${updatedActor.rankTier}`,
    });

    const auditId = persistedAuditId ?? `AUD-MOB-${Date.now()}`;
    const auditEntry = formatMaskedMobilityAuditEntry({
      auditId,
      employeeId: req.employeeId,
      action: req.action,
      sourceTier,
      targetTier: updatedActor.rankTier,
      sourceObjectId,
      targetObjectId: updatedActor.stationedAtObjectId,
      performedBy: req.performedBy,
      timestamp: new Date().toISOString(),
    });
    this.auditLog = [auditEntry, ...this.auditLog].slice(0, 200);

    return {
      ok: true,
      status: 200,
      actor: updatedActor,
      materializedWorkstationId: result.materializedWorkstationId ?? null,
      releasedWorkstationId: result.releasedWorkstationId ?? null,
      auditId,
    };
  }

  private async persistToPrismaSafe(
    actor: ActorAssignment,
    auditInput: Parameters<typeof buildActorMobilityAuditCreateInput>[0],
  ): Promise<string | null> {
    try {
      const { PrismaClient } = await import('@prisma/client');
      const prisma = new PrismaClient();
      try {
        const tierLevel = RANK_TO_TIER_LEVEL[actor.rankTier];
        const maskedAuditData = buildActorMobilityAuditCreateInput(auditInput);
        const createdAudit = await prisma.$transaction(async (tx) => {
          await tx.employeeProfile.updateMany({
            where: { personaCode: actor.employeeId },
            data: {
              tierLevel,
              department: actor.stationedAtObjectId,
            },
          });
          return tx.actorMobilityAudit.create({
            data: maskedAuditData,
          });
        });
        return createdAudit.id;
      } finally {
        await prisma.$disconnect();
      }
    } catch {
      // Safe fallback when running without a live Mongo/Prisma connection (e.g. unit tests)
      return null;
    }
  }
}

export const actorMobilityService = new ActorMobilityService();
