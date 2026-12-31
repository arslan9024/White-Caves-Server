import { Router } from 'express';
import {
  claimCaptainLead,
  dispatchCaptainTmsHandoff,
  getCaptainDashboard,
  listCaptainInventory,
  listCaptainLeads,
  lookupCaptainOwner,
  updateCaptainLeadAvailability,
  updateCaptainLeadStatus,
  updateCaptainProfile,
  verifyCaptainFiveKeyUnlock,
} from './captain.controller.js';

const captainRoutes = Router();

captainRoutes.get('/dashboard', getCaptainDashboard);
captainRoutes.post('/verify-unlock', verifyCaptainFiveKeyUnlock);
captainRoutes.patch('/leads/:id/availability', updateCaptainLeadAvailability);
captainRoutes.patch('/profile', updateCaptainProfile);
captainRoutes.get('/owner-lookup', lookupCaptainOwner);
captainRoutes.post('/leads/claim', claimCaptainLead);
captainRoutes.get('/leads', listCaptainLeads);
captainRoutes.patch('/leads/:id/status', updateCaptainLeadStatus);
captainRoutes.get('/inventory', listCaptainInventory);
captainRoutes.post('/tms-handoff', dispatchCaptainTmsHandoff);

export function createCaptainRouter() {
  return captainRoutes;
}

export default captainRoutes;
