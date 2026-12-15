import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import express from 'express';
import cookieParser from 'cookie-parser';
import request from 'supertest';

const mockFindMany = vi.fn();
const mockRevokeRefreshToken = vi.fn().mockResolvedValue(undefined);

vi.mock('../../database', () => ({
  prisma: {
    activity: {
      findMany: (...args: unknown[]) => mockFindMany(...args),
      create: vi.fn().mockResolvedValue({ id: 'act-1' }),
    },
    user: {
      update: vi.fn().mockResolvedValue({}),
    },
  },
}));

vi.mock('../../utils/refreshToken', () => ({
  revokeRefreshToken: (...args: unknown[]) => mockRevokeRefreshToken(...args),
}));

import { checkIpLockout, LOGIN_IP_LOCKOUT_THRESHOLD } from './authCommon';
import { logoutHandler } from './sessionController';

describe('authCommon.checkIpLockout & POST /api/auth/logout', () => {
  const originalEnv = process.env.NODE_ENV;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    process.env.NODE_ENV = originalEnv;
  });

  describe('checkIpLockout', () => {
    it('returns unlocked for empty or unknown IP', async () => {
      expect(await checkIpLockout('')).toEqual({
        locked: false,
        retryAfterSeconds: 0,
        failureCount: 0,
      });
      expect(await checkIpLockout('unknown')).toEqual({
        locked: false,
        retryAfterSeconds: 0,
        failureCount: 0,
      });
      expect(mockFindMany).not.toHaveBeenCalled();
    });

    it('ignores failures from other IPs and stays unlocked below threshold', async () => {
      mockFindMany.mockResolvedValue([
        { metadata: { ip: '10.0.0.2' }, createdAt: new Date() },
        { metadata: { ip: '10.0.0.2' }, createdAt: new Date() },
        { metadata: { ip: '10.0.0.1' }, createdAt: new Date() },
      ]);

      const result = await checkIpLockout('10.0.0.1');
      expect(result.locked).toBe(false);
      expect(result.failureCount).toBe(1);
    });

    it('locks IP when matching failures reach threshold and computes retryAfterSeconds', async () => {
      const oldest = new Date(Date.now() - 60_000);
      const failures = Array.from({ length: LOGIN_IP_LOCKOUT_THRESHOLD }, (_, idx) => ({
        metadata: { ip: '203.0.113.5' },
        createdAt: idx === 0 ? oldest : new Date(),
      }));
      mockFindMany.mockResolvedValue(failures);

      const result = await checkIpLockout('203.0.113.5');
      expect(result.locked).toBe(true);
      expect(result.failureCount).toBe(LOGIN_IP_LOCKOUT_THRESHOLD);
      expect(result.retryAfterSeconds).toBeGreaterThan(0);
    });
  });

  describe('POST /api/auth/logout', () => {
    function buildApp(withUser = true) {
      const app = express();
      app.use(cookieParser());
      app.use((req, _res, next) => {
        if (withUser) {
          (req as unknown as { user?: { id: string; email: string; role: string } }).user = {
            id: 'user-1',
            email: 'test@whitecaves.com',
            role: 'tenant',
          };
        }
        next();
      });
      app.post('/api/auth/logout', logoutHandler);
      return app;
    }

    it('returns 401 when user is missing/unauthenticated', async () => {
      await request(buildApp(false)).post('/api/auth/logout').expect(401);
    });

    it('returns 200 cleanly when refresh_token is missing', async () => {
      const res = await request(buildApp(true)).post('/api/auth/logout').expect(200);
      expect(res.body).toMatchObject({ success: true });
      const cookies = (res.headers['set-cookie'] as unknown as string[]) ?? [];
      expect(cookies.some(c => c.includes('HttpOnly'))).toBe(true);
      expect(cookies.some(c => /SameSite=(Lax|None)/i.test(c))).toBe(true);
    });

    it('sets Domain=.whitecaves.com, HttpOnly, and SameSite flags in production', async () => {
      process.env.NODE_ENV = 'production';
      const res = await request(buildApp(true))
        .post('/api/auth/logout')
        .set('Cookie', ['refresh_token=user-1:expired-token', 'access_token=expired.jwt'])
        .expect(200);

      const cookies = (res.headers['set-cookie'] as unknown as string[]) ?? [];
      expect(cookies.some(c => c.includes('Domain=.whitecaves.com'))).toBe(true);
      expect(cookies.some(c => c.includes('HttpOnly'))).toBe(true);
    });
  });
});
