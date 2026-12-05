/**
 * @file apiRoutes.constants.ts
 * @description Single-source-of-truth API route prefixes across Server, Frontend, and Web (AEG-047).
 */

export const API_ROUTES = {
  HEALTH: '/api/aegis/health',
  COMPLIANCE: '/api/aegis/compliance',
  AUTH: '/api/auth',
  LEADS: '/api/leads',
  PROPERTIES: '/api/properties',
  VIEWINGS: '/api/viewings',
  APPOINTMENTS: '/api/appointments',
  ACTIVITIES: '/api/activities',
  DEALS: '/api/deals',
  LEASING: '/api/leasing',
  MORTGAGE: '/api/mortgage',
  PORTALS_XML: '/api/feeds/portals.xml',
  PUBLIC: '/api/public',
} as const;

export type ApiRouteKey = keyof typeof API_ROUTES;
export type ApiRoutePath = (typeof API_ROUTES)[ApiRouteKey];
