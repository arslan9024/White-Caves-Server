/**
 * Tenant Common Utilities, Constants & Types
 */

import { Request } from 'express';

export type RouteRequest = Request<Record<string, string>>;

export { routeParamToString } from '../shared/routeParams.fp.js';

export const VALID_TENANT_STATUSES = ['active', 'inactive', 'moved_out', 'terminated'] as const;
export type ValidTenantStatus = (typeof VALID_TENANT_STATUSES)[number];

