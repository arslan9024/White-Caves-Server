import express from 'express';
import mongoose from 'mongoose';
import auth from '../../middleware/auth.js';
import ImportSession from '../../models/ImportSession.js';
import PropertyInventory from '../../models/PropertyInventory.js';
import OwnerPropertyMapping from '../../models/OwnerPropertyMapping.js';
import { getAuthenticatedUserId, buildOwnershipQuery, buildSessionLookupQuery, MAX_HISTORY_LIMIT, parseStrictInteger } from './helpers.js';
const router = express.Router();
/**
 * GET /api/inventory/import/history
 * Retrieve import history with filtering and sorting
 */
router.get('/inventory/import/history', auth, async (req: any, res: any) => {
  try {
    const { status, sortBy = 'date', limit = 50, offset = 0 } = req.query;
    const userId = getAuthenticatedUserId(req);
    const parsedLimit = parseStrictInteger(limit);
    const parsedOffset = parseStrictInteger(offset);

    if (!userId) {
      return res.status(401).json({
        success: false,
        error: 'Authentication required',
      });
    }

    if (parsedLimit === null || !Number.isInteger(parsedLimit) || parsedLimit <= 0) {
      return res.status(400).json({
        success: false,
        error: 'Invalid limit query param: expected a positive integer',
      });
    }

    if (parsedLimit > MAX_HISTORY_LIMIT) {
      return res.status(400).json({
        success: false,
        error: `Invalid limit query param: maximum allowed is ${MAX_HISTORY_LIMIT}`,
      });
    }

    if (parsedOffset === null || !Number.isInteger(parsedOffset) || parsedOffset < 0) {
      return res.status(400).json({
        success: false,
        error: 'Invalid offset query param: expected a non-negative integer',
      });
    }

    // Build query
    const query: any = buildOwnershipQuery(userId);
    if (status && status !== '') {
      query.status = status;
    }

    // Build sort
    let sortObj: Record<string, 1 | -1> = { createdAt: -1 };
    if (sortBy === 'date-asc') {
      sortObj = { createdAt: 1 };
    } else if (sortBy === 'size') {
      sortObj = { fileSize: -1 };
    } else if (sortBy === 'rows') {
      sortObj = { totalRows: -1 };
    }

    // Fetch imports
    const importsRaw = await ImportSession.find(query)
      .sort(sortObj)
      .limit(parsedLimit)
      .skip(parsedOffset)
      .lean();

    const imports = importsRaw.map((item: any) => ({
      ...item,
      sessionId: item.sessionId || String(item._id),
    }));

    // Count total
    const total = await ImportSession.countDocuments(query);

    res.json({
      success: true,
      data: {
        imports,
        total,
        hasMore: parsedOffset + parsedLimit < total,
      },
    });
  } catch (error: any) {
    console.error('Error fetching import history:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch import history',
    });
  }
});

/**
 * GET /api/inventory/import/session/:sessionId
 * Get detailed session information
 */
router.get('/inventory/import/session/:sessionId', auth, async (req: any, res: any) => {
  try {
    const userId = getAuthenticatedUserId(req);

    if (!userId) {
      return res.status(401).json({
        success: false,
        error: 'Authentication required',
      });
    }

    const session: any = await ImportSession.findOne(
      buildSessionLookupQuery(req.params.sessionId, userId)
    ).lean();

    if (!session) {
      return res.status(404).json({
        success: false,
        error: 'Session not found',
      });
    }

    res.json({
      success: true,
      data: { session },
    });
  } catch (error: any) {
    console.error('Error fetching session:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch session',
    });
  }
});

/**
 * GET /api/inventory/import/session/:sessionId/errors
 * Get errors from a specific import session
 */
router.get('/inventory/import/session/:sessionId/errors', auth, async (req: any, res: any) => {
  try {
    const userId = getAuthenticatedUserId(req);

    if (!userId) {
      return res.status(401).json({
        success: false,
        error: 'Authentication required',
      });
    }

    const session: any = await ImportSession.findOne(
      buildSessionLookupQuery(req.params.sessionId, userId)
    ).lean();

    if (!session) {
      return res.status(404).json({
        success: false,
        error: 'Session not found',
      });
    }

    res.json({
      success: true,
      data: {
        errors: session.importErrors || session.errors || [],
        totalErrors:
          session.totalErrors ||
          (Array.isArray(session.importErrors)
            ? session.importErrors.length
            : Array.isArray(session.errors)
              ? session.errors.length
              : 0),
      },
    });
  } catch (error: any) {
    console.error('Error fetching errors:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch errors',
    });
  }
});
export default router;