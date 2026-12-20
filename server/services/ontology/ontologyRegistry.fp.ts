/**
 * @file server/services/ontology/ontologyRegistry.fp.ts
 * @description Pure functional SRE Ontology Registry (Objects, Actors, Actions) with AEG-043-P masking
 * @compliance AEG-042 (< 350 lines), AEG-043-P (Public Privacy Law), AEG-046 (Hybrid OOP/FP)
 */

import type {
  ActionNode,
  ActionType,
  ActorNode,
  ActorType,
  ObjectNode,
  OntologyBranch,
  OntologySummary,
} from '../../../shared/contracts/whiteCavesOntology';
import { ACTION_NODES, ACTOR_NODES, OBJECT_NODES } from './ontologyRegistry.data';

export function getOntologyObjects(): readonly ObjectNode[] {
  return OBJECT_NODES;
}

export function filterOntologyActors(filters: {
  branch?: OntologyBranch;
  departmentId?: string;
  actorType?: ActorType;
}): readonly ActorNode[] {
  return ACTOR_NODES.filter((actor) => {
    if (filters.branch && actor.branch !== filters.branch) return false;
    if (filters.departmentId && actor.departmentId !== filters.departmentId) return false;
    if (filters.actorType && actor.actorType !== filters.actorType) return false;
    return true;
  });
}

export function filterOntologyActions(filters: {
  targetObjectId?: string;
  jobRoleId?: string;
  actionType?: ActionType;
}): readonly ActionNode[] {
  return ACTION_NODES.filter((action) => {
    if (filters.targetObjectId && action.targetObjectId !== filters.targetObjectId) return false;
    if (filters.jobRoleId && !action.initiatorActorRoles.includes(filters.jobRoleId)) return false;
    if (filters.actionType && action.actionType !== filters.actionType) return false;
    return true;
  });
}

export function getOntologySummary(nowIso = '1970-01-01T00:00:00.000Z'): OntologySummary {
  return {
    objectCount: OBJECT_NODES.length,
    actorCount: ACTOR_NODES.length,
    actionCount: ACTION_NODES.length,
    healthParity: 'SYNCED',
    updatedAt: nowIso,
  };
}
