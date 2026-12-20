/**
 * @file server/auth/contracts/auth.types.ts
 * @description Canonical authentication principal and Express request contracts.
 * @governance AEG-042 (< 350 lines), AEG-046 (12-Way Separation)
 */

import type { Request } from 'express';

export interface AuthUser {
  id: string;
  email: string;
  role: string;
  name?: string;
  phone?: string;
  accessLevel?: number;
  tier?: string;
}

export interface AuthRequest extends Request {
  user?: AuthUser;
}

export interface JwtPayload {
  id?: string;
  sub?: string;
  email: string;
  role: string;
  name?: string;
  phone?: string;
  accessLevel?: number;
  tier?: string;
}

export interface ServicePrincipal extends AuthUser {
  readonly tier: 'INTERNAL_SERVICE';
  readonly accessLevel: 4;
}
