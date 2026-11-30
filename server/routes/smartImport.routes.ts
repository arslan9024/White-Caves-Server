// @ts-nocheck
import express from 'express';
import uploadAndMappingRoutes from './smartImport/uploadAndMappingRoutes.js';
import executionAndQueryRoutes from './smartImport/executionAndQueryRoutes.js';

const router = express.Router();
router.use(uploadAndMappingRoutes);
router.use(executionAndQueryRoutes);

export default router;