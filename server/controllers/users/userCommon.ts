/**
 * User Common Constants, Types & Validation Helpers
 */

import { Request } from 'express';
import { ROLE_ALIAS_MAP } from '../../middleware/rbac.js';

export type { RouteRequest } from '../shared/routeParams.fp.js';

export { routeParamToString } from '../shared/routeParams.fp.js';

// All role strings accepted by the PATCH endpoint.
// Includes both canonical backend roles and frontend UI aliases.
export const ALL_VALID_ROLES = Object.keys(ROLE_ALIAS_MAP);

// Valid status strings
export const VALID_STATUSES = ['active', 'pending', 'inactive', 'suspended', 'rejected'] as const;
export type UserStatus = (typeof VALID_STATUSES)[number];

