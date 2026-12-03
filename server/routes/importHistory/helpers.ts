import mongoose from 'mongoose';
import ImportSession from '../../models/ImportSession.js';
import PropertyInventory from '../../models/PropertyInventory.js';
import OwnerPropertyMapping from '../../models/OwnerPropertyMapping.js';

const adminOnly = (req: any, res: any, next: any) => {
  if (!req.user || (req.user.role !== 'admin' && req.user.role !== 'superadmin')) {
    return res.status(403).json({
      success: false,
      error: 'Admin access required',
    });
  }

  return next();
};

const getAuthenticatedUserId = (req: any) => req.user?.id || req.user?._id || null;

const buildOwnershipQuery = (userId: any) => ({
  $or: [{ userId }, { importedBy: userId }],
});

const buildSessionLookupQuery = (rawSessionId: any, userId: any) => {
  const conditions: Array<Record<string, any>> = [{ sessionId: rawSessionId }];

  if (mongoose.Types.ObjectId.isValid(rawSessionId)) {
    conditions.push({ _id: rawSessionId });
  }

  return {
    ...buildOwnershipQuery(userId),
    $and: [{ $or: conditions }],
  };
};

const ADMIN_COLLECTIONS = [
  { name: 'import_sessions', model: ImportSession },
  { name: 'property_inventory', model: PropertyInventory },
  { name: 'owner_property_mappings', model: OwnerPropertyMapping },
];

const MAX_HISTORY_LIMIT = 500;

const parseStrictInteger = (value: any) => {
  const raw = String(value ?? '').trim();
  if (!/^\d+$/.test(raw)) {
    return null;
  }
  return Number.parseInt(raw, 10);
};

// ============ IMPORT HISTORY ROUTES ============

export { adminOnly, getAuthenticatedUserId, buildOwnershipQuery, buildSessionLookupQuery, ADMIN_COLLECTIONS, MAX_HISTORY_LIMIT, parseStrictInteger };