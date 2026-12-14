import express from 'express';
import cors from 'cors';
import request from 'supertest';
import { describe, it, expect, afterEach } from 'vitest';
import {
  buildRefreshCookieClearOptions,
  buildRefreshCookieOptions,
} from './cookieOptions.fp.js';
import { buildAllowedCorsOrigins, isCorsOriginAllowed } from '../../config/cors.js';

describe('SSO Cookie Domain & Subdomain CORS Integration', () => {
  const originalNodeEnv = process.env.NODE_ENV;

  afterEach(() => {
    process.env.NODE_ENV = originalNodeEnv;
  });

  it('emits Domain=.whitecaves.com, HttpOnly, Secure, SameSite=Lax on set-cookie and clearCookie in production', async () => {
    process.env.NODE_ENV = 'production';
    const app = express();
    app.post('/api/auth/login-test', (_req, res) => {
      res.cookie('refresh_token', 'user-1:token-abc', buildRefreshCookieOptions('production'));
      res.status(200).json({ ok: true });
    });
    app.post('/api/auth/logout-test', (_req, res) => {
      res.clearCookie('refresh_token', buildRefreshCookieClearOptions('production'));
      res.status(200).json({ ok: true });
    });

    const loginRes = await request(app).post('/api/auth/login-test').expect(200);
    const setCookie = loginRes.headers['set-cookie']?.[0] ?? '';
    expect(setCookie).toContain('Domain=.whitecaves.com');
    expect(setCookie).toContain('Path=/api/auth');
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('Secure');
    expect(setCookie).toContain('SameSite=Lax');

    const logoutRes = await request(app).post('/api/auth/logout-test').expect(200);
    const clearCookie = logoutRes.headers['set-cookie']?.[0] ?? '';
    expect(clearCookie).toContain('Domain=.whitecaves.com');
    expect(clearCookie).toContain('Path=/api/auth');
    expect(clearCookie).toContain('HttpOnly');
    expect(clearCookie).toContain('Secure');
    expect(clearCookie).toContain('SameSite=Lax');
  });

  it('uses host-only cookie (no Domain) in non-production for localhost dev', async () => {
    const app = express();
    app.post('/api/auth/login-dev', (_req, res) => {
      res.cookie('refresh_token', 'user-1:token-dev', buildRefreshCookieOptions('development'));
      res.status(200).json({ ok: true });
    });

    const res = await request(app).post('/api/auth/login-dev').expect(200);
    const setCookie = res.headers['set-cookie']?.[0] ?? '';
    expect(setCookie).not.toContain('Domain=');
    expect(setCookie).toContain('SameSite=Lax');
    expect(setCookie).toContain('HttpOnly');
  });

  it('passes CORS preflight (OPTIONS) with credentials: true for all 6 subdomains, apex, and dev ports', async () => {
    const allowedOrigins = buildAllowedCorsOrigins([], 'production');
    const app = express();
    app.use(
      cors({
        origin: (origin, cb) => {
          cb(null, isCorsOriginAllowed(origin, allowedOrigins, null, 'production'));
        },
        credentials: true,
      })
    );
    app.get('/api/health', (_req, res) => res.json({ ok: true }));

    const testOrigins = [
      'https://whitecaves.com',
      'https://auth.whitecaves.com',
      'https://hub.whitecaves.com',
      'https://tenant.whitecaves.com',
      'https://landlord.whitecaves.com',
      'https://buyer.whitecaves.com',
      'https://seller.whitecaves.com',
      'http://localhost:5173',
      'http://localhost:3001',
    ];

    for (const origin of testOrigins) {
      const res = await request(app)
        .options('/api/health')
        .set('Origin', origin)
        .set('Access-Control-Request-Method', 'GET')
        .expect(204);

      expect(res.headers['access-control-allow-origin']).toBe(origin);
      expect(res.headers['access-control-allow-credentials']).toBe('true');
    }
  });
});
