/**
 * @file server/services/ontology/projectors/rupActionRealization.fp.ts
 * @description Pure FP RUP Use-Case Packages -> Use Cases -> Atomic Tasks & Triad projection.
 * @governance AEG-042 (< 350 lines), AEG-046 (Pure FP), AEG-047 (Strict TypeScript)
 */

import type {
  OntologyEdge,
  OntologyNode,
  RupTriadResponse,
} from '../../../../shared/contracts/ontologyRelation.contract.js';
import type {
  RUPBatchAction,
  RUPUnitAction,
} from '../../../../shared/types/cardinality.fp.js';

export interface RupUseCaseSpec {
  id: string;
  packageId: string;
  label: string;
  actorId: string;
  actorLabel: string;
  objectId: string;
  objectLabel: string;
  aegisGate: string;
}

export const RUP_USE_CASES: readonly RupUseCaseSpec[] = [
  {
    id: 'UC-105',
    packageId: 'PKG_DEPT_01',
    label: 'UC-105: Cluster Gate Pass Approval',
    actorId: 'STK_GATE_SECURITY',
    actorLabel: 'Gate Security (Cluster)',
    objectId: 'REG_PROPERTIES',
    objectLabel: 'Properties Registry',
    aegisGate: 'AEG-043-P',
  },
  {
    id: 'UC-601',
    packageId: 'PKG_DEPT_06',
    label: 'UC-601: Execute Residential Lease',
    actorId: 'EMP_ZOE_LEASE',
    actorLabel: 'Zoe-Lease (AI)',
    objectId: 'REG_DEALS',
    objectLabel: 'Deals Registry',
    aegisGate: 'DLD-EJARI-1500MS',
  },
  {
    id: 'UC-602',
    packageId: 'PKG_DEPT_05',
    label: 'UC-602: Execute Off-Plan Primary Developer SPA & Oqood',
    actorId: 'EMP-CLAIRE',
    actorLabel: 'Claire Sinclair (SUP-OP-06)',
    objectId: 'OBJ_ACTIVITY_OFF_PLAN_PRIMARY',
    objectLabel: 'Off-Plan Primary Activity (SPA & Oqood)',
    aegisGate: 'DLD-OQOOD-SPA',
  },
  {
    id: 'UC-603',
    packageId: 'PKG_DEPT_05',
    label: 'UC-603: Execute Secondary Resale DLD Trustee Transfer',
    actorId: 'EMP-VICTORIA',
    actorLabel: 'Victoria Sterling (SUP-SM-06)',
    objectId: 'OBJ_ACTIVITY_SECONDARY_RESALE',
    objectLabel: 'Secondary Resale Activity (DLD Trustee)',
    aegisGate: 'DLD-TRUSTEE-GATE-1-TO-9',
  },
  {
    id: 'UC-608',
    packageId: 'PKG_DEPT_05',
    label: 'UC-608: A2A Co-Broke Referral',
    actorId: 'STK_EXTERNAL_AGENT',
    actorLabel: 'External A2A Agent',
    objectId: 'REG_LEADS',
    objectLabel: 'Leads Registry',
    aegisGate: 'AEG-043-P',
  },
  {
    id: 'UC-702',
    packageId: 'PKG_DEPT_07',
    label: 'UC-702: Verify Property & DEWA',
    actorId: 'EMP_ZOE_PM',
    actorLabel: 'Zoe-PM (AI)',
    objectId: 'REG_PROPERTIES',
    objectLabel: 'Properties Registry',
    aegisGate: 'AEG-043-P',
  },
] as const;

export function buildRupActionSwimlane(): {
  nodes: OntologyNode[];
  edges: OntologyEdge[];
} {
  const nodes: OntologyNode[] = [];
  const edges: OntologyEdge[] = [];
  const seenIds = new Set<string>();

  for (const uc of RUP_USE_CASES) {
    if (!seenIds.has(uc.actorId)) {
      seenIds.add(uc.actorId);
      nodes.push({
        id: uc.actorId,
        kind: 'ACTOR',
        branchScope: 'SHARED',
        tierLevel: 1,
        label: uc.actorLabel,
      });
    }

    if (!seenIds.has(uc.id)) {
      seenIds.add(uc.id);
      nodes.push({
        id: uc.id,
        kind: 'ACTION',
        branchScope: 'SHARED',
        tierLevel: 2,
        label: uc.label,
        subtitle: `Gate: ${uc.aegisGate}`,
      });
    }

    if (!seenIds.has(uc.objectId)) {
      seenIds.add(uc.objectId);
      nodes.push({
        id: uc.objectId,
        kind: 'OBJECT',
        branchScope: 'SHARED',
        tierLevel: 3,
        label: uc.objectLabel,
      });
    }

    edges.push(
      {
        id: `edge-exec-${uc.actorId}-${uc.id}`,
        source: uc.actorId,
        target: uc.id,
        sourceKind: 'ACTOR',
        targetKind: 'ACTION',
        verb: 'EXECUTES',
        isCrossDomain: true,
        aegisGate: uc.aegisGate,
      },
      {
        id: `edge-mut-${uc.id}-${uc.objectId}`,
        source: uc.id,
        target: uc.objectId,
        sourceKind: 'ACTION',
        targetKind: 'OBJECT',
        verb: 'MUTATES',
        isCrossDomain: true,
        aegisGate: uc.aegisGate,
      },
    );
  }

  return { nodes, edges };
}

export function projectRupTriadForNode(nodeId: string): RupTriadResponse {
  const matched = RUP_USE_CASES.filter(
    (uc) => uc.id === nodeId || uc.actorId === nodeId || uc.objectId === nodeId,
  );
  const activeCases = matched.length > 0 ? matched : RUP_USE_CASES.slice(0, 2);

  const actors: OntologyNode[] = activeCases.map((uc) => ({
    id: uc.actorId,
    kind: 'ACTOR',
    branchScope: 'SHARED',
    tierLevel: 1,
    label: uc.actorLabel,
  }));

  const actions: OntologyNode[] = activeCases.map((uc) => ({
    id: uc.id,
    kind: 'ACTION',
    branchScope: 'SHARED',
    tierLevel: 2,
    label: uc.label,
    subtitle: `Gate: ${uc.aegisGate}`,
  }));

  const objects: OntologyNode[] = activeCases.map((uc) => ({
    id: uc.objectId,
    kind: 'OBJECT',
    branchScope: 'SHARED',
    tierLevel: 3,
    label: uc.objectLabel,
  }));

  const edges: OntologyEdge[] = activeCases.flatMap((uc) => [
    {
      id: `triad-exec-${uc.actorId}-${uc.id}`,
      source: uc.actorId,
      target: uc.id,
      sourceKind: 'ACTOR',
      targetKind: 'ACTION',
      verb: 'EXECUTES',
      isCrossDomain: true,
      aegisGate: uc.aegisGate,
    },
    {
      id: `triad-mut-${uc.id}-${uc.objectId}`,
      source: uc.id,
      target: uc.objectId,
      sourceKind: 'ACTION',
      targetKind: 'OBJECT',
      verb: 'MUTATES',
      isCrossDomain: true,
      aegisGate: uc.aegisGate,
    },
  ]);

  const focusNode: OntologyNode =
    actors.find((n) => n.id === nodeId) ??
    actions.find((n) => n.id === nodeId) ??
    objects.find((n) => n.id === nodeId) ?? {
      id: nodeId,
      kind: 'OBJECT',
      branchScope: 'SHARED',
      tierLevel: 2,
      label: nodeId,
    };

  return { focusNode, actors, actions, objects, edges };
}

/** Bind a single-use-case RUPUnitAction (AEG-052). */
export const projectUseCaseUnitAction: RUPUnitAction<RupUseCaseSpec, RupTriadResponse> = {
  cardinality: 'SINGLE',
  name: 'PROJECT_RUP_USE_CASE_TRIAD',
  execute: (target) => projectRupTriadForNode(target.record.id),
};

/** Bind a collection-level RUPBatchAction (AEG-052). */
export const projectUseCaseBatchAction: RUPBatchAction<
  RupUseCaseSpec,
  readonly RupTriadResponse[]
> = {
  cardinality: 'COLLECTION',
  name: 'PROJECT_RUP_USE_CASE_BATCH',
  execute: (collection) => collection.items.map((uc) => projectRupTriadForNode(uc.id)),
};
