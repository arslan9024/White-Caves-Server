import type { Express } from 'express';
import authMiddleware from '../middleware/auth.js';
import { requireMdFounder } from '../middleware/mdFounderGuard.js';
import { enforceDataClassificationMatrix } from '../../src/middleware/dataClassification.js';
import landlordPortalRoutes from './landlord.js';
import tenantPortalRoutes from './tenantPortal.js';
import { roleRequestRouter, adminRoleRequestRouter } from './roleRequests.js';
import { adminUsersRouter } from './adminUsers.js';
import lindaProxyRoutes from './linda-proxy.js';
import sanctumMeshRoutes from './sanctumMesh.js';
import sanctumRoutes from './sanctum.js';
import aiAgentsRoutes from './aiAgents.js';
import daisyRoutes from './daisy.js';
import leasingFormulaRoutes from './leasingFormula.js';
import leasingWorkflowsRoutes from './leasingWorkflows.js';
import leasingPropertyRoutes from './leasingPropertyRoutes.js';
import leasingOpsRoutes from './leasingOps.js';
import akoyaPromotionRoutes from './akoyaPromotionRoutes.js';
import cobrokeRoutes from './cobroke.routes.js';
import { createOffPlanSalesDealsRouter } from './offPlanSalesDeals.routes.js';

/**
 * Mounts Sovereign, AICC-Sanctum, Leasing, Portal, and Co-Broke domain routes.
 * Extracted from `registry.ts` to satisfy AEG-042 (<350 lines/file).
 * AEG-051: Default classification INTERNAL (`X-Data-Classification` enforced by middleware).
 */
export function mountSovereignRoutes(app: Express): void {
  // Landlord Portal API — stats, properties, maintenance, finances for the portal
  app.use('/api/landlord', authMiddleware, landlordPortalRoutes);

  // Tenant Portal API — lease, payments, documents, maintenance for the tenant portal
  app.use('/api/portal/tenant', authMiddleware, tenantPortalRoutes);

  // Role Request APIs — user self-service requests + admin approval queue
  app.use('/api/users/role-request', authMiddleware, roleRequestRouter);
  app.use('/api/hq', authMiddleware, requireMdFounder);
  app.use('/api/aicc-sanctum', authMiddleware, requireMdFounder);
  app.use('/api/admin', authMiddleware, requireMdFounder);
  app.use('/api/admin/role-requests', authMiddleware, requireMdFounder, enforceDataClassificationMatrix(), adminRoleRequestRouter);
  app.use('/api/admin/users', authMiddleware, requireMdFounder, enforceDataClassificationMatrix(), adminUsersRouter);
  app.use('/api/linda/proxy', lindaProxyRoutes);

  // AICC-Sanctum Agent Hierarchy API — Zoe COO, 12 Directors, 108 Managers (CONFIDENTIAL / MD-01)
  app.use('/api/sanctum', authMiddleware, requireMdFounder, enforceDataClassificationMatrix(), sanctumMeshRoutes);
  app.use('/api/sanctum', authMiddleware, requireMdFounder, enforceDataClassificationMatrix(), sanctumRoutes);

  // AI Zoe Department Agent Dispatch & Telemetry (LindaWhatsAppAgent, DaisyLeasingAgent)
  app.use('/api/ai/agents', authMiddleware, aiAgentsRoutes);

  // Daisy Residential Leasing, AI Listing Web Crawler, Ejari Drafts, Receipts & 90-Day Renewals
  app.use('/api/daisy', authMiddleware, daisyRoutes);

  // Sovereign 10-SIM Hunter/Closer, RBAC Clearance, 12-Stage Tenancy Lifecycle & MD Calendar Formula
  app.use('/api/leasing-formula', authMiddleware, leasingFormulaRoutes);
  app.use('/api/leasing-formula', authMiddleware, leasingWorkflowsRoutes);

  // Unified End-to-End Leasing Operations API (Leads, Viewings, Contract Closing, Linda Takeover & Slash Commands)
  app.use('/api/leasing', leasingPropertyRoutes);
  app.use('/api/leasing', leasingOpsRoutes);

  // Akoya PMS Codec Batch Promotion API (GorahaBot → Hot Inventory)
  app.use('/api/akoya', authMiddleware, akoyaPromotionRoutes);

  // DAMAC Hills 2 A2A Co-Broking & Agent D2 Network (Linda & Nina)
  app.use('/api/cobroke', authMiddleware, cobrokeRoutes);

  // Off-Plan Primary Sales Deals (Claire Sinclair · SUP-OP-06 · Floor 6)
  app.use('/api/off-plan-sales/deals', createOffPlanSalesDealsRouter());
}
