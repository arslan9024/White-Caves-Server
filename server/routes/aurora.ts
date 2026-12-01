// @ts-nocheck
/**
 * Aurora API Routes — Barrel
 */
import express from 'express';
import analysisRouter from './aurora_chunks/auroraAnalysisRoutes.js';
import srsRouter from './aurora_chunks/auroraSrsRoutes.js';

const router = express.Router();

router.use('/', analysisRouter);
router.use('/', srsRouter);

export default router;
