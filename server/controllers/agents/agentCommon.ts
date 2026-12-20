/**
 * Agent Common Constants, Types & Parameters
 */

import { routeParamToString, type RouteRequest } from '../shared/routeParams.fp.js';

export { routeParamToString, type RouteRequest };

export const CACHE_TTL_AGENTS = 300; // 5 minutes

export const VALID_STATUSES = ['active', 'inactive', 'pending', 'suspended'] as const;
export const VALID_DEPARTMENTS = [
  'sales',
  'leasing',
  'support',
  'management',
  'marketing',
  'finance',
  'hr',
  'it',
] as const;

