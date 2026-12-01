// @ts-nocheck
/**
 * Plans Routes — Barrel
 */
import express from 'express';
import crudRouter from './plans_chunks/plansCrudRoutes.js';
import aiRouter from './plans_chunks/plansAiRoutes.js';

const router = express.Router();

router.use('/', crudRouter);
router.use('/', aiRouter);

export default router;
