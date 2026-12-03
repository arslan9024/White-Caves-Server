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
import ImportSession from '../../models/ImportSession.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const getAuthenticatedUserId = (req: any) => req.user?.id || req.user?._id || null;

const buildSessionOwnershipQuery = (sessionId: any, userId: any) => ({
  _id: sessionId,
  $or: [{ userId }, { importedBy: userId }],
});

const findSessionForUser = (sessionId: any, userId: any) => {
  if (!mongoose.Types.ObjectId.isValid(sessionId)) {
    return null;
  }

  return ImportSession.findOne(buildSessionOwnershipQuery(sessionId, userId));
};

const ALLOWED_DEDUPLICATION_STRATEGIES = ['keep', 'overwrite', 'version', 'manual'];
const ALLOWED_VALIDATION_STRATEGIES = ['strict', 'lenient', 'balanced'];
const ALLOWED_EXECUTION_STRATEGIES = ALLOWED_VALIDATION_STRATEGIES;
const IMPORT_REQUIRED_FIELDS = ['ownerName', 'area', 'pNumber'];

const isPlainObject = (value: any) =>
  Boolean(value) &&
  typeof value === 'object' &&
  !Array.isArray(value) &&
  value.constructor === Object;

const isValidMappingPayload = (mapping: any) =>
  isPlainObject(mapping) &&
  Object.entries(mapping).every(
    ([key, value]: any) =>
      typeof key === 'string' &&
      key.trim().length > 0 &&
      typeof value === 'string' &&
      value.trim().length > 0
  );

const normalizeMappingToken = (value: any) =>
  String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');

const hasRequiredFieldMappings = (mapping: any, requiredFields = IMPORT_REQUIRED_FIELDS) => {
  if (!isValidMappingPayload(mapping)) {
    return false;
  }

  const normalizedKeys = new Set(Object.keys(mapping).map(normalizeMappingToken));
  const normalizedValues = new Set(Object.values(mapping).map(normalizeMappingToken));

  return requiredFields.every((field: any) => {
    const normalized = normalizeMappingToken(field);
    return normalizedKeys.has(normalized) || normalizedValues.has(normalized);
  });
};

const resolveExecutionColumnMapping = (sessionMapping: any, parseResultMapping: any) => {
  if (hasRequiredFieldMappings(sessionMapping)) {
    return sessionMapping;
  }

  if (hasRequiredFieldMappings(parseResultMapping)) {
    return parseResultMapping;
  }

  return sessionMapping || parseResultMapping || {};
};

const isValidClusterAssignmentsPayload = (clusterAssignments: any) =>
  isPlainObject(clusterAssignments) &&
  Object.entries(clusterAssignments).every(
    ([key, value]: any) =>
      typeof key === 'string' &&
      key.trim().length > 0 &&
      typeof value === 'string' &&
      value.trim().length > 0
  );

const isValidOptionalSheetName = (sheetName: any) =>
  sheetName === undefined || sheetName === null || typeof sheetName === 'string';

const isValidOptionalBoolean = (value: any) => value === undefined || typeof value === 'boolean';

const normalizeMappingPayload = (mapping: any) =>
  Object.fromEntries(
    Object.entries(mapping).map(([key, value]: any) => [String(key).trim(), String(value).trim()])
  );

const isValidParseDataArray = (value: any) => Array.isArray(value);

const getImportErrorStatus = (errorMessage: any) => {
  const message = String(errorMessage || '');
  const badRequestPatterns = [
    'Worksheet not found',
    'Import file not found',
    'Only .xlsx, .xls, and .csv files are supported',
    'File too large',
  ];

  return badRequestPatterns.some((pattern: any) => message.includes(pattern)) ? 400 : 500;
};

// Multer configuration
const uploadDir = path.join(__dirname, '../uploads');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (req: any, file: any, cb: any) => {
    cb(null, uploadDir);
  },
  filename: (req: any, file: any, cb: any) => {
    const timestamp = Date.now();
    cb(null, `import_${timestamp}_${file.originalname}`);
  },
});

const fileFilter = (req: any, file: any, cb: any) => {
  const allowedExtensions = ['.xlsx', '.xls', '.csv'];
  const ext = path.extname(file.originalname).toLowerCase();

  if (allowedExtensions.includes(ext)) {
    cb(null, true);
  } else {
    cb(new Error('Only .xlsx, .xls, and .csv files are supported'));
  }
};

const upload = multer({
  storage,
  fileFilter,
  limits: { fileSize: 50 * 1024 * 1024 }, // 50MB max
});

const uploadSingleImportFile = (req: any, res: any, next: any) => {
  upload.single('file')(req, res, (error: any) => {
    if (!error) {
      return next();
    }

    if (error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({
        success: false,
        error: 'File too large: maximum supported size is 50MB',
      });
    }

    return res.status(getImportErrorStatus(error.message)).json({
      success: false,
      error: error.message,
    });
  });
};

/**
 * POST /api/inventory/import/upload
 * Upload Excel/CSV file and extract metadata
 */
export {
  uploadSingleImportFile,
  findSessionForUser,
  getImportErrorStatus,
  isValidMappingPayload,
  isValidClusterAssignmentsPayload,
  isValidOptionalSheetName,
  isValidOptionalBoolean,
  isValidParseDataArray,
  ALLOWED_DEDUPLICATION_STRATEGIES,
  ALLOWED_VALIDATION_STRATEGIES,
  ALLOWED_EXECUTION_STRATEGIES,
  normalizeMappingPayload,
  hasRequiredFieldMappings,
  IMPORT_REQUIRED_FIELDS,
  buildSessionOwnershipQuery,
  resolveExecutionColumnMapping,
};