/**
 * @file networkConfig.fp.ts
 * @description Pure functional URL builders, port resolvers, and CORS origin helpers (AEG-046, AEG-047).
 * Zero side effects; deterministic inputs/outputs.
 */

import {
  CANONICAL_PORTS,
  type ApiEndpointPath,
  type ServiceKey,
} from './ports.constants.js';

/**
 * Safely parses an environment port string with fallback to `CANONICAL_PORTS[service]`.
 */
export function resolveServicePort(service: ServiceKey, envPort?: string): number {
  if (!envPort) {
    return CANONICAL_PORTS[service];
  }
  const parsed = Number.parseInt(envPort.trim(), 10);
  if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 65535) {
    return CANONICAL_PORTS[service];
  }
  return parsed;
}

/**
 * Builds a canonical local HTTP origin for the given service.
 */
export function buildLocalOrigin(service: ServiceKey, envPort?: string): string {
  const port = resolveServicePort(service, envPort);
  return `http://localhost:${port}`;
}

/**
 * Resolves the API base URL, defaulting to `'/api'` for Vite same-origin proxy
 * unless an explicit non-empty base URL is provided.
 */
export function resolveApiBaseUrl(envViteApiUrl?: string): string {
  const trimmed = envViteApiUrl?.trim();
  if (!trimmed) {
    return '/api';
  }
  return trimmed.replace(/\/+$/, '') || '/api';
}

/**
 * Cleanly joins a base URL and an API endpoint path without double `/api/api` prefixes.
 * Example: `buildApiEndpointUrl('/api/aegis/health', '/api')` -> `'/api/aegis/health'`.
 */
export function buildApiEndpointUrl(
  endpoint: ApiEndpointPath,
  baseUrl?: string,
): string {
  const resolvedBase = resolveApiBaseUrl(baseUrl);
  if (resolvedBase === '/api') {
    return endpoint;
  }
  if (resolvedBase.endsWith('/api') && endpoint.startsWith('/api/')) {
    return `${resolvedBase}${endpoint.slice(4)}`;
  }
  return `${resolvedBase}${endpoint}`;
}

/**
 * Returns the canonical local CORS origins derived strictly from `CANONICAL_PORTS`.
 */
export function getAllowedLocalOrigins(): readonly string[] {
  const { frontend, web } = CANONICAL_PORTS;
  return [
    `http://localhost:${frontend}`,
    `http://localhost:${web}`,
    `http://127.0.0.1:${frontend}`,
    `http://127.0.0.1:${web}`,
  ] as const;
}
