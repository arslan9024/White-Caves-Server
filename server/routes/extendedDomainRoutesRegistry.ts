/**
 * Extended Domain Route Registry (AEG-042 <350-line slice of server/routes/registry.ts)
 */
import type { Express } from 'express';
import authMiddleware from '../middleware/auth.js';
import { strictLimiter } from '../middleware/rateLimiter.js';
import contractsRoutes from './contracts.js';
import jobApplicationsRoutes from './jobApplications.js';
import hrOffersRoutes from './hrOffers.routes.js';
import hrOffersPublicRoutes from './hrOffersPublic.routes.js';
import appointmentsRoutes from './appointments.js';

export function mountExtendedDomainRoutes(app: Express): void {
  // Contracts API — full CRUD via contracts router
  app.use('/api/contracts', authMiddleware, contractsRoutes);

  // Job Applications API
  app.use('/api/job-applications', jobApplicationsRoutes);

  // Floor 3 HR Job Offer Engine API (AEG-042 / AEG-051)
  app.use('/api/hr/offers', authMiddleware, hrOffersRoutes);
  app.use('/api/public/hr-offers', strictLimiter, hrOffersPublicRoutes);

  // Appointments API — full CRUD via appointments router
  app.use('/api/appointments', authMiddleware, appointmentsRoutes);
}
