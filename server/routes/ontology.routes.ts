/**
 * @file server/routes/ontology.routes.ts
 * @description Read-only SRE Ontology endpoints (/api/aegis/ontology/*)
 * @compliance AEG-042 (< 350 lines), AEG-043-P (Public Privacy Law), AEG-051 (Fail-Closed)
 */

import { Router, type Request, type Response } from 'express';
import type { ActionType, ActorType, OntologyBranch } from '../../shared/contracts/whiteCavesOntology';
import {
  filterOntologyActions,
  filterOntologyActors,
  getOntologyObjects,
  getOntologySummary,
} from '../services/ontology/ontologyRegistry.fp';
import {
  queryPaginatedOntologyNodes,
  type OntologyBranchQuery,
} from '../services/ontology/ontologyNodesPagination.fp';
import { ontologyGraphService } from '../services/ontology/ontologyGraph.service';
import type {
  EmployeeWorkforceType,
  RegistryDomain,
} from '../../shared/contracts/ontologyDomain.contract';

export const ontologyRouter = Router();

ontologyRouter.get('/nodes', (req: Request, res: Response) => {
  res.setHeader('X-Data-Classification', 'INTERNAL');
  const parentId = typeof req.query.parentId === 'string' && req.query.parentId.length > 0 ? req.query.parentId : null;
  const branch = typeof req.query.branch === 'string' ? (req.query.branch as OntologyBranchQuery) : 'ALL';
  const cursor = typeof req.query.cursor === 'string' ? req.query.cursor : null;
  const limit = typeof req.query.limit === 'string' ? Number(req.query.limit) : 36;
  const q = typeof req.query.q === 'string' ? req.query.q : null;

  res.json(queryPaginatedOntologyNodes({ parentId, branch, cursor, limit, q }));
});

ontologyRouter.get('/summary', (_req: Request, res: Response) => {
  res.setHeader('X-Data-Classification', 'INTERNAL');
  res.json(getOntologySummary());
});

ontologyRouter.get('/objects', (_req: Request, res: Response) => {
  res.setHeader('X-Data-Classification', 'INTERNAL');
  res.json({ objects: getOntologyObjects() });
});

ontologyRouter.get('/actors', (req: Request, res: Response) => {
  res.setHeader('X-Data-Classification', 'INTERNAL');
  const branch = typeof req.query.branch === 'string' ? (req.query.branch as OntologyBranch) : undefined;
  const departmentId = typeof req.query.departmentId === 'string' ? req.query.departmentId : undefined;
  const actorType = typeof req.query.actorType === 'string' ? (req.query.actorType as ActorType) : undefined;

  res.json({ actors: filterOntologyActors({ branch, departmentId, actorType }) });
});

ontologyRouter.get('/actions', (req: Request, res: Response) => {
  res.setHeader('X-Data-Classification', 'INTERNAL');
  const targetObjectId = typeof req.query.targetObjectId === 'string' ? req.query.targetObjectId : undefined;
  const jobRoleId = typeof req.query.jobRoleId === 'string' ? req.query.jobRoleId : undefined;
  const actionType = typeof req.query.actionType === 'string' ? (req.query.actionType as ActionType) : undefined;

  res.json({ actions: filterOntologyActions({ targetObjectId, jobRoleId, actionType }) });
});

ontologyRouter.get('/triad/objects', (req: Request, res: Response) => {
  res.setHeader('X-Data-Classification', 'INTERNAL');
  const parentId = typeof req.query.parentId === 'string' ? req.query.parentId : undefined;
  const domain = typeof req.query.domain === 'string' ? (req.query.domain as RegistryDomain) : undefined;
  const workforceType = typeof req.query.workforceType === 'string' ? (req.query.workforceType as EmployeeWorkforceType) : undefined;
  const cursor = typeof req.query.cursor === 'string' ? req.query.cursor : undefined;
  const limit = typeof req.query.limit === 'string' ? Number(req.query.limit) : undefined;

  res.json(ontologyGraphService.getObjectsSlice({ parentId, domain, workforceType, cursor, limit }));
});

ontologyRouter.get('/triad/actors', (req: Request, res: Response) => {
  res.setHeader('X-Data-Classification', 'INTERNAL');
  const parentId = typeof req.query.parentId === 'string' ? req.query.parentId : undefined;
  const workforceType = typeof req.query.workforceType === 'string' ? (req.query.workforceType as EmployeeWorkforceType) : undefined;
  const cursor = typeof req.query.cursor === 'string' ? req.query.cursor : undefined;
  const limit = typeof req.query.limit === 'string' ? Number(req.query.limit) : undefined;

  res.json(ontologyGraphService.getActorsSlice({ parentId, workforceType, cursor, limit }));
});

ontologyRouter.get('/triad/actions', (_req: Request, res: Response) => {
  res.setHeader('X-Data-Classification', 'INTERNAL');
  res.json(ontologyGraphService.getActionsSlice());
});

ontologyRouter.get('/relations/:nodeId', (req: Request, res: Response) => {
  res.setHeader('X-Data-Classification', 'INTERNAL');
  const nodeId = typeof req.params.nodeId === 'string' ? req.params.nodeId : 'WHITE_CAVES_ROOT';
  res.json(ontologyGraphService.getRelationsForNode(nodeId));
});
