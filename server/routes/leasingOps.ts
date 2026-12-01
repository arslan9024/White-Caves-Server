/**
 * Internal Leasing Operations Routes — Barrel
 */
import { Router } from 'express';
import leadsAndViewingsRouter from './leasingOps_chunks/leasingLeadsAndViewings.js';
import contractsAndOpsRouter from './leasingOps_chunks/leasingContractsAndOps.js';

const router = Router();

router.use('/', leadsAndViewingsRouter);
router.use('/', contractsAndOpsRouter);

export default router;
