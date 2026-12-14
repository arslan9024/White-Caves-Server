import type { CookieOptions } from 'express';

const REFRESH_COOKIE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const REFRESH_COOKIE_PATH = '/api/auth';
const SHARED_COOKIE_DOMAIN = '.whitecaves.com';

/**
 * Builds consistent refresh_token cookie attributes for both set-cookie and clearCookie.
 * In production, scopes the cookie to `.whitecaves.com` with `sameSite: 'lax'` and `secure: true`.
 * In non-production, falls back to host-only (`domain: undefined`) for localhost dev.
 */
export function buildRefreshCookieClearOptions(
  nodeEnv: string | undefined = process.env.NODE_ENV
): CookieOptions {
  const isProd = nodeEnv === 'production';
  return {
    httpOnly: true,
    secure: isProd,
    sameSite: 'lax',
    domain: isProd ? SHARED_COOKIE_DOMAIN : undefined,
    path: REFRESH_COOKIE_PATH,
  };
}

export function buildRefreshCookieOptions(
  nodeEnv: string | undefined = process.env.NODE_ENV
): CookieOptions {
  return {
    ...buildRefreshCookieClearOptions(nodeEnv),
    maxAge: REFRESH_COOKIE_MAX_AGE_MS,
  };
}
