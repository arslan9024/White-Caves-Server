import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { AppError } from './errorHandler.js';

export const CSRF_COOKIE_NAME = 'csrf_token';
const CSRF_HEADER_NAME = 'x-csrf-token';

const isCrossSiteHttps = (res: Response): boolean => {
  if (process.env.NODE_ENV === 'production') return true;
  const req = res.req;
  if (!req) return false;
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').toLowerCase();
  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || '').toLowerCase();
  return proto === 'https' && host.includes('whitecaves.com');
};

const buildCsrfCookieOptions = (res: Response) => {
  const crossSite = isCrossSiteHttps(res);
  return {
    httpOnly: false,
    secure: crossSite,
    sameSite: crossSite ? ('none' as const) : ('lax' as const),
    domain: crossSite ? '.whitecaves.com' : undefined,
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/',
  };
};

export const issueCsrfToken = (res: Response): string => {
  const token = crypto.randomBytes(32).toString('hex');
  res.cookie(CSRF_COOKIE_NAME, token, buildCsrfCookieOptions(res));
  return token;
};

export const clearCsrfToken = (res: Response): void => {
  const crossSite = isCrossSiteHttps(res);
  res.clearCookie(CSRF_COOKIE_NAME, {
    path: '/',
    secure: crossSite,
    sameSite: crossSite ? ('none' as const) : ('lax' as const),
    domain: crossSite ? '.whitecaves.com' : undefined,
  });
};

export const requireDoubleSubmitCsrf = (req: Request, _res: Response, next: NextFunction): void => {
  const csrfCookie = req.cookies?.[CSRF_COOKIE_NAME] as string | undefined;
  const csrfHeader = req.get(CSRF_HEADER_NAME);

  if (!csrfCookie || !csrfHeader) {
    next(new AppError('CSRF token is required', 403, { code: 'CSRF_TOKEN_MISSING' }));
    return;
  }

  const expected = Buffer.from(csrfCookie, 'utf8');
  const received = Buffer.from(csrfHeader, 'utf8');
  if (expected.length !== received.length || !crypto.timingSafeEqual(expected, received)) {
    next(new AppError('Invalid CSRF token', 403, { code: 'CSRF_TOKEN_INVALID' }));
    return;
  }

  next();
};
