// Pure FP helpers for Centralized SSO role payloads & open-redirect protection

const DEFAULT_FALLBACK_URL = 'https://app.whitecaves.com';

export interface SsoRolesPayload {
  roles: string[];
  primaryRole: string;
}

/**
 * Normalizes a user's stored role into a canonical SSO roles array and primaryRole.
 */
export function resolveUserRolesPayload(role: string | null | undefined): SsoRolesPayload {
  const raw = (role || 'employee').trim().toLowerCase();
  const normalized =
    raw === 'owner' || raw === 'superadmin' || raw === 'managing_director'
      ? 'md'
      : raw === 'department_director' || raw === 'director'
        ? 'md'
        : raw;

  return {
    roles: [normalized],
    primaryRole: normalized,
  };
}

/**
 * Validates a `?returnTo=` URL to prevent open-redirect vulnerabilities.
 * Only allows `whitecaves.com` or `*.whitecaves.com` (and `localhost` / `127.0.0.1` in non-prod).
 */
export function validateReturnToUrl(
  returnTo: string | null | undefined,
  nodeEnv: string | undefined = process.env.NODE_ENV
): string {
  if (!returnTo || typeof returnTo !== 'string') {
    return DEFAULT_FALLBACK_URL;
  }

  try {
    const parsed = new URL(returnTo.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return DEFAULT_FALLBACK_URL;
    }

    const host = parsed.hostname.toLowerCase();
    const isWhiteCaves = host === 'whitecaves.com' || host.endsWith('.whitecaves.com');
    const isLocalDev =
      nodeEnv !== 'production' &&
      (host === 'localhost' || host === '127.0.0.1' || host.endsWith('.localhost'));

    if (isWhiteCaves || isLocalDev) {
      return parsed.toString();
    }

    return DEFAULT_FALLBACK_URL;
  } catch {
    return DEFAULT_FALLBACK_URL;
  }
}
