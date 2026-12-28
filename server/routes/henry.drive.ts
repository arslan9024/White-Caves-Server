// sequenceIndex: 1.1.8.2.2.3 — Henry Legal & Compliance · RouteDrive · Routes
import { Router } from 'express';
import { prisma } from '../database.js';
import { type AuthRequest } from '../middleware/auth.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';
import { requireMinRole } from '../middleware/rbac.js';
import { createLogger } from '../utils/logger.js';
import { documentId, documentOwner, validateDocumentLinks, vaultKey } from '../services/henry/documentVault.js';
import { driveConfigured, driveOAuth } from '../services/henry/driveGoogle.js';
import { disconnectDrive, finishDriveOAuth, startDriveOAuth, type DriveConnectionData } from '../services/henry/driveConnection.js';
import { openDrive } from '../services/henry/driveCrypto.js';
import { approveDriveFolders, downloadDriveSource, driveLimits, freshDriveSource, indexDrive, reviewDriveSource, searchDrive } from '../services/henry/driveIndex.js';
import {
  getServiceAccountStatus,
  indexDH2ClusterFolders,
  listServiceAccountFolders,
  syncDH2UnitFolderToListing,
} from '../services/henry/driveServiceAccount.js';
import {
  auditAreaFormula,
  DEFAULT_INVENTORY_ROOT_ID,
  enforceUnitFormula,
  ensureUnitStructure,
  inspectUnitFolder,
  listAreas,
  listProjectsInArea,
  listUnitsInProject,
  mergeDuplicateFolders,
  queryPropertyUnit,
  STANDARD_UNIT_SUBFOLDERS,
  verifyInventoryRootAccess,
} from '../services/henry/driveInventoryManager.js';

const router = Router();
const log = createLogger('HenryDriveRoutes');
router.use(requireMinRole('agent'), (_req: any, res: any, next: any) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  next();
});
const owner = (req: AuthRequest) => documentOwner(req.user?.id);
const session = (req: AuthRequest) => req.get('authorization') || '';
router.get('/status', asyncHandler(async (req: AuthRequest, res: any) => {
  const ownerUserId = owner(req);
  let configured = driveConfigured();
  try { vaultKey(); driveOAuth(); } catch { configured = false; }
  if (!configured) { res.json({ success: true, data: { configured: false, connected: false, roots: [] } }); return; }
  const row = await prisma.henryDriveConnection.findUnique({ where: { ownerUserId } });
  const data = row ? openDrive<DriveConnectionData>(row.encryptedPayload) : null;
  res.json({ success: true, data: { configured, connected: !!data, roots: data?.roots || [],
    identity: data ? JSON.parse(data.identity).label : undefined, indexedAt: data?.indexedAt, partial: data?.partial } });
}));
router.post('/connect', asyncHandler(async (req: AuthRequest, res: any) => {
  res.json({ success: true, data: await startDriveOAuth(owner(req), session(req)) });
}));
router.post('/finish', asyncHandler(async (req: AuthRequest, res: any) => {
  await finishDriveOAuth(owner(req), session(req), req.body || {});
  res.json({ success: true, data: { connected: true } });
}));
router.post('/folders', asyncHandler(async (req: AuthRequest, res: any) => {
  res.json({ success: true, data: { roots: await approveDriveFolders(owner(req), req.body || {}) } });
}));
router.post('/index', asyncHandler(async (req: AuthRequest, res: any) => {
  res.json({ success: true, data: await indexDrive(owner(req)) });
}));
router.post('/search', asyncHandler(async (req: AuthRequest, res: any) => {
  res.json({ success: true, data: await searchDrive(owner(req), req.body || {}) });
}));
router.post('/sources/:id/review', asyncHandler(async (req: AuthRequest, res: any) => {
  res.json({ success: true, data: await reviewDriveSource(owner(req), req.params.id, req.body || {}) });
}));
router.post('/sources/:id/original', asyncHandler(async (req: AuthRequest, res: any) => {
  const original = await downloadDriveSource(owner(req), req.params.id, req.body?.version);
  res.setHeader('X-Henry-Drive-Proof', original.proof);
  res.setHeader('Content-Type', original.mime);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Disposition', 'attachment; filename="drive-original"');
  res.send(original.bytes);
}));
router.get('/dossiers/:kind/:entityId', asyncHandler(async (req: AuthRequest, res: any) => {
  const ownerUserId = owner(req);
  const map = { client: 'leadId', property: 'propertyId', tenancy: 'tenancyId', transaction: 'transactionId' } as const;
  const kind = req.params.kind;
  if (typeof kind !== 'string' || !Object.hasOwn(map, kind)) throw new AppError('Invalid dossier type', 400);
  const field = map[kind as keyof typeof map];
  const entityId = documentId(req.params.entityId);
  await validateDocumentLinks(ownerUserId, { [field]: entityId });
  const rows = await prisma.henryDriveSource.findMany({ where: { ownerUserId, [field]: entityId }, take: 26, orderBy: { id: 'asc' } });
  const sources: any[] = [];
  const deadline = Date.now() + driveLimits.scanMilliseconds;
  let partial = rows.length > 25;
  for (const row of rows.slice(0, 25)) {
    if (Date.now() >= deadline) { partial = true; break; }
    try {
      const fresh = await freshDriveSource(ownerUserId, row.id);
      if (fresh.source.reviewedVersion === fresh.info.version)
        sources.push({ id: row.id, name: fresh.info.name, version: fresh.info.version, modified: fresh.info.modified, stale: false });
    } catch {
      sources.push({ id: row.id, name: 'Stale or unavailable Drive citation — review again', stale: true });
    }
  }
  res.json({ success: true, data: { sources, partial, inventoryOnly: true } });
}));
router.post('/disconnect', asyncHandler(async (req: AuthRequest, res: any) => {
  if (req.body?.confirmed !== true) throw new AppError('Confirm clearing this connection and its local index', 400);
  await disconnectDrive(owner(req));
  res.json({ success: true, data: { disconnected: true } });
}));
// Henry Service Account Drive Sync (zero-popup read-only indexing for DAMAC Hills 2 cluster folders)
router.get('/service-account/status', asyncHandler(async (_req: AuthRequest, res: any) => {
  const status = getServiceAccountStatus();
  if (!status.configured) { res.json({ success: true, data: { ...status, accessible: false, folderCount: 0 } }); return; }
  try {
    const listed = await listServiceAccountFolders();
    res.json({
      success: true,
      data: {
        ...status,
        accessible: true,
        folderCount: listed.folders.length,
        sampleFolders: listed.folders.slice(0, 10).map((f: any) => ({ id: f.id, name: f.name })),
      },
    });
  } catch (err: any) {
    const msg = err instanceof Error ? err.message : 'Service account Drive check failed';
    res.json({ success: true, data: { ...status, accessible: false, folderCount: 0, note: msg } });
  }
}));
router.get('/service-account/folders', asyncHandler(async (req: AuthRequest, res: any) => {
  const parentId = typeof req.query.parentId === 'string' && req.query.parentId.trim() ? req.query.parentId.trim() : undefined;
  res.json({ success: true, data: await listServiceAccountFolders(parentId) });
}));
router.post('/service-account/index-dh2', asyncHandler(async (req: AuthRequest, res: any) => {
  const rootFolderId = typeof req.body?.rootFolderId === 'string' && req.body.rootFolderId.trim() ? req.body.rootFolderId.trim() : undefined;
  res.json({ success: true, data: await indexDH2ClusterFolders(rootFolderId) });
}));
router.post('/service-account/sync-listing', asyncHandler(async (req: AuthRequest, res: any) => {
  const { folderId, cluster, unitName, propertyId, annualRentAed, bedrooms } = req.body || {};
  if (!folderId || typeof folderId !== 'string') throw new AppError('folderId is required', 400);
  res.json({
    success: true,
    data: await syncDH2UnitFolderToListing({
      folderId,
      cluster: typeof cluster === 'string' ? cluster : 'DAMAC Hills 2',
      unitName: typeof unitName === 'string' ? unitName : 'DH2 Residence',
      propertyId: typeof propertyId === 'string' ? propertyId : undefined,
      annualRentAed: typeof annualRentAed === 'number' ? annualRentAed : undefined,
      bedrooms: typeof bedrooms === 'number' ? bedrooms : undefined,
    }),
  });
}));
// Henry Inventory Folder Manager (Area -> Project -> Unit -> [House Pictures, Landlord Docs, Tenant Docs, Tenancy Contract, Other])
router.get('/inventory/access', asyncHandler(async (req: AuthRequest, res: any) => {
  const rootFolderId = typeof req.query.rootFolderId === 'string' && req.query.rootFolderId.trim()
    ? req.query.rootFolderId.trim()
    : DEFAULT_INVENTORY_ROOT_ID;
  res.json({ success: true, data: await verifyInventoryRootAccess(rootFolderId) });
}));
router.get('/inventory/areas', asyncHandler(async (req: AuthRequest, res: any) => {
  const rootFolderId = typeof req.query.rootFolderId === 'string' && req.query.rootFolderId.trim()
    ? req.query.rootFolderId.trim()
    : DEFAULT_INVENTORY_ROOT_ID;
  res.json({ success: true, data: { rootFolderId, areas: await listAreas(rootFolderId) } });
}));
router.get('/inventory/areas/:area/projects', asyncHandler(async (req: AuthRequest, res: any) => {
  const rootFolderId = typeof req.query.rootFolderId === 'string' && req.query.rootFolderId.trim()
    ? req.query.rootFolderId.trim()
    : DEFAULT_INVENTORY_ROOT_ID;
  res.json({ success: true, data: await listProjectsInArea(String(req.params.area), rootFolderId) });
}));
router.get('/inventory/areas/:area/projects/:project/units', asyncHandler(async (req: AuthRequest, res: any) => {
  const rootFolderId = typeof req.query.rootFolderId === 'string' && req.query.rootFolderId.trim()
    ? req.query.rootFolderId.trim()
    : DEFAULT_INVENTORY_ROOT_ID;
  res.json({
    success: true,
    data: await listUnitsInProject(String(req.params.area), String(req.params.project), rootFolderId),
  });
}));
router.get('/inventory/areas/:area/projects/:project/units/:unit', asyncHandler(async (req: AuthRequest, res: any) => {
  const rootFolderId = typeof req.query.rootFolderId === 'string' && req.query.rootFolderId.trim()
    ? req.query.rootFolderId.trim()
    : DEFAULT_INVENTORY_ROOT_ID;
  res.json({
    success: true,
    data: await inspectUnitFolder({
      areaName: String(req.params.area),
      projectName: String(req.params.project),
      unitNumber: String(req.params.unit),
      rootFolderId,
    }),
  });
}));
router.post('/inventory/units/ensure', asyncHandler(async (req: AuthRequest, res: any) => {
  const { areaName, projectName, unitNumber, rootFolderId, extraSubfolders } = req.body || {};
  if (!areaName || !projectName || !unitNumber) {
    throw new AppError('areaName, projectName, and unitNumber are required', 400);
  }
  res.json({
    success: true,
    data: {
      standardSubfolders: STANDARD_UNIT_SUBFOLDERS,
      structure: await ensureUnitStructure({
        areaName: String(areaName),
        projectName: String(projectName),
        unitNumber: String(unitNumber),
        rootFolderId: typeof rootFolderId === 'string' ? rootFolderId : undefined,
        extraSubfolders: Array.isArray(extraSubfolders) ? extraSubfolders.map(String) : undefined,
      }),
    },
  });
}));
router.get('/inventory/query', asyncHandler(async (req: AuthRequest, res: any) => {
  const area = String(req.query.area || '').trim();
  const project = String(req.query.project || '').trim();
  const unitNumber = String(req.query.unit || req.query.unitNumber || '').trim();
  if (!area || !project || !unitNumber) {
    throw new AppError('Query parameters area, project, and unit are required', 400);
  }
  const rootFolderId = typeof req.query.rootFolderId === 'string' && req.query.rootFolderId.trim()
    ? req.query.rootFolderId.trim()
    : DEFAULT_INVENTORY_ROOT_ID;
  res.json({ success: true, data: await queryPropertyUnit({ area, project, unitNumber, rootFolderId }) });
}));
router.post('/inventory/enforce', asyncHandler(async (req: AuthRequest, res: any) => {
  const { areaName, projectName, unitNumber, rootFolderId, extraSubfolders, dryRun, mergeDuplicates, trashEmptyDuplicates } = req.body || {};
  if (!areaName || !projectName || !unitNumber) {
    throw new AppError('areaName, projectName, and unitNumber are required', 400);
  }
  res.json({
    success: true,
    data: await enforceUnitFormula({
      areaName: String(areaName),
      projectName: String(projectName),
      unitNumber: String(unitNumber),
      rootFolderId: typeof rootFolderId === 'string' ? rootFolderId : undefined,
      extraSubfolders: Array.isArray(extraSubfolders) ? extraSubfolders.map(String) : undefined,
      dryRun: dryRun === true,
      mergeDuplicates: mergeDuplicates !== false,
      trashEmptyDuplicates: trashEmptyDuplicates === true,
    }),
  });
}));
router.get('/inventory/audit/:area', asyncHandler(async (req: AuthRequest, res: any) => {
  const rootFolderId = typeof req.query.rootFolderId === 'string' && req.query.rootFolderId.trim()
    ? req.query.rootFolderId.trim()
    : DEFAULT_INVENTORY_ROOT_ID;
  res.json({ success: true, data: await auditAreaFormula(String(req.params.area), rootFolderId) });
}));
router.post('/inventory/merge-duplicates', asyncHandler(async (req: AuthRequest, res: any) => {
  const { parentId, dryRun, trashEmptyDuplicates } = req.body || {};
  if (!parentId || typeof parentId !== 'string') throw new AppError('parentId is required', 400);
  res.json({
    success: true,
    data: await mergeDuplicateFolders(parentId, {
      dryRun: dryRun !== false,
      trashEmptyDuplicates: trashEmptyDuplicates === true,
    }),
  });
}));
// Never send provider error objects (which can include codes, headers and credentials) to logs or clients.
router.use((error: unknown, _req: AuthRequest, _res: unknown, next: (error: Error) => void) => {
  if (error instanceof AppError) { next(error); return; }
  log.warn('Drive operation failed; no provider details recorded');
  next(new AppError('Drive unavailable. Check account access, reconnect or retry.', 502));
});
export default router;
