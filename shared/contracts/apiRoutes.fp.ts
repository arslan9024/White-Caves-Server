/**
 * @file apiRoutes.fp.ts
 * @description Pure functional API route builders with `/api` deduplication (AEG-046, AEG-047).
 */

import type { ApiRoutePath } from './apiRoutes.constants.js';

export function buildApiRouteUrl(
  route: ApiRoutePath,
  baseUrl = '/api',
  subPath = '',
): string {
  const cleanBase = baseUrl.trim().replace(/\/+$/, '') || '/api';
  const cleanSub = subPath ? `/${subPath.replace(/^\/+/, '')}` : '';
  if (cleanBase === '/api') {
    return `${route}${cleanSub}`;
  }
  if (cleanBase.endsWith('/api') && route.startsWith('/api/')) {
    return `${cleanBase}${route.slice(4)}${cleanSub}`;
  }
  return `${cleanBase}${route}${cleanSub}`;
}
