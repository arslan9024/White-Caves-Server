// @ts-nocheck
import express from 'express';
import historyRoutes from './importHistory/historyRoutes.js';
import reportRoutes from './importHistory/reportRoutes.js';
import adminRoutes from './importHistory/adminRoutes.js';

const router = express.Router();
router.use(historyRoutes);
router.use(reportRoutes);
router.use(adminRoutes);

export default router;