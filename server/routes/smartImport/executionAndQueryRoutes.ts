/**
 * Smart Mary Import Routes
 * Handles Excel/CSV file upload, validation, and import processing
 */

import express from 'express';
import multer from 'multer';
import mongoose from 'mongoose';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import * as excelImportService from '../../services/excelImportService.js';
import * as importValidationEngine from '../../services/importValidationEngine.js';
import * as importExecutionEngine from '../../services/importExecutionEngine.js';
import { getAuthenticatedUserId } from '../importHistory/helpers.js';
import {
  findSessionForUser,
  getImportErrorStatus,
  isValidOptionalSheetName,
  isValidOptionalBoolean,
  isValidParseDataArray,
  isValidClusterAssignmentsPayload,
  ALLOWED_DEDUPLICATION_STRATEGIES,
  ALLOWED_VALIDATION_STRATEGIES,
  ALLOWED_EXECUTION_STRATEGIES,
  hasRequiredFieldMappings,
  IMPORT_REQUIRED_FIELDS,
  resolveExecutionColumnMapping,
} from './uploadMiddleware.js';
import ImportSession from '../../models/ImportSession.js';

const router = express.Router();
router.post('/:sessionId/validate', async (req: any, res: any) => {
  try {
    const userId = getAuthenticatedUserId(req);
    if (!userId) {
      return res.status(401).json({ success: false, error: 'Authentication required' });
    }

    if (!isValidOptionalSheetName(req.body.sheetName)) {
      return res.status(400).json({
        success: false,
        error: 'Invalid sheetName payload: expected a string',
      });
    }

    const validationStrategy = req.body.strategy || 'balanced';
    if (!ALLOWED_VALIDATION_STRATEGIES.includes(validationStrategy)) {
      return res.status(400).json({
        success: false,
        error: `Invalid validation strategy: ${validationStrategy}`,
      });
    }

    const session: any = await findSessionForUser(req.params.sessionId, userId);
    if (!session) {
      return res.status(404).json({
        success: false,
        error: 'Import session not found',
      });
    }

    const parseResult = await excelImportService.parseExcelFile(session.filePath, {
      sheetName: req.body.sheetName || session.sheetName,
    });

    if (!isValidParseDataArray(parseResult.data)) {
      return res.status(500).json({
        success: false,
        error: 'Invalid parser payload: data must be an array',
      });
    }

    const validation = await importValidationEngine.validateAllRows(
      parseResult.data,
      validationStrategy,
      {
        requiredFields: IMPORT_REQUIRED_FIELDS,
        fieldTypes: {},
      }
    );

    // Check for orphaned records
    const orphaned = importValidationEngine.detectOrphanedRecords(parseResult.data);

    res.json({
      success: true,
      data: {
        validation,
        orphanedRecords: orphaned,
        isReady: validation.isValid && orphaned.length === 0,
      },
    });
  } catch (error: any) {
    res.status(getImportErrorStatus(error.message)).json({
      success: false,
      error: error.message,
    });
  }
});

/**
 * POST /api/inventory/import/:sessionId/execute
 * Execute import with batch processing
 */
router.post('/:sessionId/execute', async (req: any, res: any) => {
  try {
    const userId = getAuthenticatedUserId(req);
    if (!userId) {
      return res.status(401).json({ success: false, error: 'Authentication required' });
    }

    if (!isValidOptionalSheetName(req.body.sheetName)) {
      return res.status(400).json({
        success: false,
        error: 'Invalid sheetName payload: expected a string',
      });
    }

    if (!isValidOptionalBoolean(req.body.dryRun)) {
      return res.status(400).json({
        success: false,
        error: 'Invalid dryRun payload: expected a boolean',
      });
    }

    const deduplicationStrategy = req.body.deduplicationStrategy || 'keep';
    if (!ALLOWED_DEDUPLICATION_STRATEGIES.includes(deduplicationStrategy)) {
      return res.status(400).json({
        success: false,
        error: `Invalid deduplicationStrategy: ${deduplicationStrategy}`,
      });
    }

    const executionStrategy = req.body.strategy || 'balanced';
    if (!ALLOWED_VALIDATION_STRATEGIES.includes(executionStrategy)) {
      return res.status(400).json({
        success: false,
        error: `Invalid execution strategy: ${executionStrategy}`,
      });
    }

    const clusterAssignments = req.body.clusterAssignments || {};
    if (!isValidClusterAssignmentsPayload(clusterAssignments)) {
      return res.status(400).json({
        success: false,
        error:
          'Invalid clusterAssignments payload: expected an object of string-to-string mappings',
      });
    }

    const session: any = await findSessionForUser(req.params.sessionId, userId);
    if (!session) {
      return res.status(404).json({
        success: false,
        error: 'Import session not found',
      });
    }

    // Parse data
    const parseResult = await excelImportService.parseExcelFile(session.filePath, {
      sheetName: req.body.sheetName || session.sheetName,
    });

    if (!isValidParseDataArray(parseResult.data)) {
      return res.status(500).json({
        success: false,
        error: 'Invalid parser payload: data must be an array',
      });
    }

    const effectiveColumnMapping = resolveExecutionColumnMapping(
      session.columnMapping,
      parseResult.columnMapping
    );

    if (!hasRequiredFieldMappings(effectiveColumnMapping)) {
      return res.status(400).json({
        success: false,
        error: `Unable to execute import: required column mappings missing (${IMPORT_REQUIRED_FIELDS.join(', ')})`,
      });
    }

    // Optional: dry-run validation
    if (req.body.dryRun) {
      const dryRunResult = await importValidationEngine.dryRun(parseResult.data, session._id, {
        strategy: executionStrategy,
        requiredFields: IMPORT_REQUIRED_FIELDS,
      });

      return res.json({
        success: true,
        data: {
          dryRun: true,
          ...dryRunResult,
        },
      });
    }

    // Update status only for real execution
    session.status = 'processing';
    await session.save();

    // Execute actual import
    const importResult = await importExecutionEngine.executeImport(session._id, parseResult.data, {
      columnMapping: effectiveColumnMapping,
      statusMap: {},
      clusterAssignments,
      deduplicationStrategy,
      importStrategy: executionStrategy,
      dryRun: false,
      batchSize: 100,
    });

    const finalizedSession = await findSessionForUser(req.params.sessionId, userId);

    res.json({
      success: true,
      data: {
        sessionId: session._id,
        status: finalizedSession?.status || session.status,
        ...importResult,
      },
    });
  } catch (error: any) {
    // Update session on error
    try {
      const userId = getAuthenticatedUserId(req);
      const session: any = userId ? await findSessionForUser(req.params.sessionId, userId) : null;
      if (session) {
        session.status = 'failed';
        session.importErrors = [{ error: error.message }];
        await session.save();
      }
    } catch (updateError: any) {
      console.error('Failed to update session on error:', updateError);
    }

    res.status(getImportErrorStatus(error.message)).json({
      success: false,
      error: error.message,
    });
  }
});

/**
 * GET /api/inventory/import/:sessionId
 * Get import session details and progress
 */
router.get('/:sessionId', async (req: any, res: any) => {
  try {
    const userId = getAuthenticatedUserId(req);
    if (!userId) {
      return res.status(401).json({ success: false, error: 'Authentication required' });
    }

    const session: any = await findSessionForUser(req.params.sessionId, userId);
    if (!session) {
      return res.status(404).json({
        success: false,
        error: 'Import session not found',
      });
    }

    res.json({
      success: true,
      data: {
        session,
      },
    });
  } catch (error: any) {
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
});

/**
 * GET /api/inventory/import/:sessionId/errors
 * Get detailed error and duplicate reports
 */
router.get('/:sessionId/errors', async (req: any, res: any) => {
  try {
    const userId = getAuthenticatedUserId(req);
    if (!userId) {
      return res.status(401).json({ success: false, error: 'Authentication required' });
    }

    const session: any = await findSessionForUser(req.params.sessionId, userId);
    if (!session) {
      return res.status(404).json({
        success: false,
        error: 'Import session not found',
      });
    }

    res.json({
      success: true,
      data: {
        errors: session.importErrors || [],
        duplicates: session.duplicates || [],
        totalErrors: (session.importErrors || []).length,
        totalDuplicates: (session.duplicates || []).length,
      },
    });
  } catch (error: any) {
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
});

export default router;
