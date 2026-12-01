// @ts-nocheck
/**
 * Signatures Routes — Barrel
 */
import express from 'express';
import requestRouter from './signatures_chunks/signatureRequestRoutes.js';
import statusRouter from './signatures_chunks/signatureStatusRoutes.js';

const router = express.Router();

router.use('/', requestRouter);
router.use('/', statusRouter);

export default router;
