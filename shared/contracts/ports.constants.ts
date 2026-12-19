/**
 * @file ports.constants.ts
 * @description Single-source-of-truth canonical ports, API endpoints, and frontend routes
 * mirrored from `ports.manifest.json` (AEG-047).
 */

export const CANONICAL_PORTS = {
  server: 5000,
  frontend: 5173,
  web: 3001,
  studio: 5555,
} as const;

export const API_ENDPOINTS = {
  health: '/api/aegis/health',
  compliance: '/api/aegis/compliance',
  leads: '/api/leads',
  viewings: '/api/viewings',
  portalsXml: '/api/feeds/portals.xml',
  whatsappFleet: '/api/whatsapp/fleet',
} as const;

export const FRONTEND_ROUTES = {
  serverStatus: '/server-status',
  whatsappFleet: '/server-status/whatsapp-fleet',
  aiams: '/dashboard/aiams',
} as const;

export type ServiceKey = keyof typeof CANONICAL_PORTS;
export type CanonicalPort = (typeof CANONICAL_PORTS)[ServiceKey];
export type ApiEndpointPath = (typeof API_ENDPOINTS)[keyof typeof API_ENDPOINTS];
export type FrontendRoutePath = (typeof FRONTEND_ROUTES)[keyof typeof FRONTEND_ROUTES];
