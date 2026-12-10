import {
  ZOE_COO_IDENTITY,
  ZOE_DEPARTMENT_ROUTES,
  type ZoeDepartmentRoute,
} from './ZoeCouncil.constants.js';

export interface ZoeDispatchResult {
  coo: typeof ZOE_COO_IDENTITY;
  route: ZoeDepartmentRoute;
  dispatchedAt: string;
}

export class ZoeCouncil {
  getIdentity() {
    return ZOE_COO_IDENTITY;
  }

  resolveDepartmentRoute(domainKey: string): ZoeDepartmentRoute {
    const normalized = domainKey.trim().toUpperCase();
    return ZOE_DEPARTMENT_ROUTES[normalized] ?? ZOE_DEPARTMENT_ROUTES.OPERATIONS;
  }

  dispatchOperation(domainKey: string): ZoeDispatchResult {
    return {
      coo: ZOE_COO_IDENTITY,
      route: this.resolveDepartmentRoute(domainKey),
      dispatchedAt: new Date().toISOString(),
    };
  }
}

export const zoeCouncil = new ZoeCouncil();
