import type { NextFunction, Request, Response } from 'express';

export type ServerRoleSubdomain = 'md' | 'captain' | 'hunter' | 'employee';
export type ServerOntologyBranch = 'aicc-sanctum' | 'white-caves-hq';

export interface SubdomainRbacDecision {
  readonly allowed: boolean;
  readonly subdomain: ServerRoleSubdomain;
  readonly maskAeg043P: boolean;
  readonly statusCode: number;
  readonly reason?: string;
}

const SUBDOMAIN_ALLOWED_ROLES: Readonly<Record<ServerRoleSubdomain, readonly string[]>> = {
  md: ['owner', 'managing_director', 'md', 'admin', 'super_admin'],
  captain: ['captain', 'team_leader', 'manager', 'supervisor', 'owner', 'managing_director', 'md', 'admin'],
  hunter: ['hunter', 'external_scout', 'agent'],
  employee: ['employee', 'staff', 'agent', 'captain', 'manager', 'owner', 'managing_director', 'md', 'admin', 'super_admin'],
};

const SUBDOMAIN_ALLOWED_BRANCHES: Readonly<
  Record<ServerRoleSubdomain, readonly ServerOntologyBranch[]>
> = {
  md: ['aicc-sanctum', 'white-caves-hq'],
  captain: ['aicc-sanctum', 'white-caves-hq'],
  hunter: ['white-caves-hq'],
  employee: ['white-caves-hq'],
};

export function extractSubdomainFromHeaders(
  portalHeader?: string,
  originOrHost?: string
): ServerRoleSubdomain {
  const cleanHeader = (portalHeader ?? '').trim().toLowerCase();
  if (cleanHeader === 'md' || cleanHeader === 'captain' || cleanHeader === 'hunter' || cleanHeader === 'employee') {
    return cleanHeader;
  }

  const host = (originOrHost ?? '')
    .replace(/^https?:\/\//i, '')
    .split(':')[0]
    .split('.')[0]
    .trim()
    .toLowerCase();

  if (host === 'md' || host === 'captain' || host === 'hunter' || host === 'employee') {
    return host;
  }

  return 'employee';
}

export function evaluateSubdomainRbac(params: {
  readonly subdomain: ServerRoleSubdomain;
  readonly jwtRole: string;
  readonly targetActorId?: string;
  readonly selfActorId?: string;
  readonly branch?: ServerOntologyBranch;
  readonly fourKeyUnlocked?: boolean;
  readonly isMutation?: boolean;
}): SubdomainRbacDecision {
  const normalizedRole = params.jwtRole.trim().toLowerCase();
  const allowedRoles = SUBDOMAIN_ALLOWED_ROLES[params.subdomain];

  if (!allowedRoles.includes(normalizedRole)) {
    return {
      allowed: false,
      subdomain: params.subdomain,
      maskAeg043P: params.subdomain === 'hunter' && !params.fourKeyUnlocked,
      statusCode: 403,
      reason: `Role '${params.jwtRole}' is not permitted on '${params.subdomain}' subdomain.`,
    };
  }

  if (params.branch && !SUBDOMAIN_ALLOWED_BRANCHES[params.subdomain].includes(params.branch)) {
    return {
      allowed: false,
      subdomain: params.subdomain,
      maskAeg043P: params.subdomain === 'hunter' && !params.fourKeyUnlocked,
      statusCode: 403,
      reason: `Subdomain '${params.subdomain}' cannot access branch '${params.branch}'.`,
    };
  }

  const isCrossActorMutation =
    Boolean(params.isMutation) &&
    Boolean(params.targetActorId) &&
    Boolean(params.selfActorId) &&
    params.targetActorId !== params.selfActorId;

  if (isCrossActorMutation && (params.subdomain === 'hunter' || params.subdomain === 'employee')) {
    return {
      allowed: false,
      subdomain: params.subdomain,
      maskAeg043P: params.subdomain === 'hunter' && !params.fourKeyUnlocked,
      statusCode: 403,
      reason: `Cross-actor mutation is forbidden for '${params.subdomain}' without RUP delegation.`,
    };
  }

  return {
    allowed: true,
    subdomain: params.subdomain,
    maskAeg043P: params.subdomain === 'hunter' && !params.fourKeyUnlocked,
    statusCode: 200,
  };
}

/**
 * Express middleware enforcing subdomain + actor scope + AEG-043-P masking flag.
 */
export function requireSubdomainScope(req: Request, res: Response, next: NextFunction): void {
  const subdomain = extractSubdomainFromHeaders(
    req.headers['x-portal-subdomain'] as string | undefined,
    (req.headers.origin as string | undefined) || req.headers.host
  );

  const user = (req as Request & { user?: { role?: string; id?: string; fourKeyUnlocked?: boolean } })
    .user;
  if (!user) {
    next();
    return;
  }
  const jwtRole = user.role ?? 'employee';
  const branchHeader = (req.headers['x-ontology-branch'] as ServerOntologyBranch | undefined);
  const isMutation = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method.toUpperCase());

  const rawActorId = req.params.actorId;
  const targetActorId = Array.isArray(rawActorId) ? rawActorId[0] : rawActorId;

  const decision = evaluateSubdomainRbac({
    subdomain,
    jwtRole,
    targetActorId,
    selfActorId: user?.id,
    branch: branchHeader,
    fourKeyUnlocked: Boolean(user?.fourKeyUnlocked),
    isMutation,
  });

  if (!decision.allowed) {
    res.status(decision.statusCode).json({
      success: false,
      message: decision.reason ?? 'Subdomain access denied',
    });
    return;
  }

  (req as Request & { aeg043pMasked?: boolean; roleSubdomain?: ServerRoleSubdomain }).aeg043pMasked =
    decision.maskAeg043P;
  (req as Request & { roleSubdomain?: ServerRoleSubdomain }).roleSubdomain = decision.subdomain;
  next();
}
