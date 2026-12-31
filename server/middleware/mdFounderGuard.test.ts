// server/middleware/mdFounderGuard.test.ts
import { describe, expect, it, vi } from 'vitest';
import type { NextFunction, Request, Response } from 'express';
import { FOUNDER_EMAIL } from '../auth/constants/authPolicy.constants.js';
import { isMdFounderUser } from './mdFounderGuard.fp.js';
import { requireMdFounder } from './mdFounderGuard.js';

function createMockRes() {
  const headers: Record<string, string> = {};
  const res = {
    statusCode: 200,
    body: undefined as unknown,
    setHeader: vi.fn((k: string, v: string) => {
      headers[k.toLowerCase()] = v;
    }),
    status: vi.fn(function (this: { statusCode: number }, code: number) {
      this.statusCode = code;
      return this;
    }),
    json: vi.fn(function (this: { body: unknown }, payload: unknown) {
      this.body = payload;
      return this;
    }),
  };
  return { res: res as unknown as Response & { statusCode: number; body: unknown }, headers };
}

describe('mdFounderGuard (Tier-3 CONFIDENTIAL_MD_ONLY)', () => {
  it('allows MANAGING_DIRECTOR with verified Founder Gmail', () => {
    const decision = isMdFounderUser({
      role: 'MANAGING_DIRECTOR',
      email: FOUNDER_EMAIL,
    });
    expect(decision.allowed).toBe(true);
    expect(decision.statusCode).toBe(200);
  });

  it('rejects MANAGING_DIRECTOR with non-founder email (403)', () => {
    const decision = isMdFounderUser({
      role: 'MANAGING_DIRECTOR',
      email: 'other@whitecaves.com',
    });
    expect(decision.allowed).toBe(false);
    expect(decision.statusCode).toBe(403);
  });

  it.each(['CAPTAIN', 'AGENT', 'TENANT', 'ADMIN', 'EMPLOYEE'])(
    'rejects non-MD role %s with 403 even if email matches',
    (role) => {
      const decision = isMdFounderUser({ role, email: FOUNDER_EMAIL });
      expect(decision.allowed).toBe(false);
      expect(decision.statusCode).toBe(403);
    }
  );

  it('Express middleware returns 403 for CAPTAIN and calls next() for MD Founder', () => {
    const { res: resBlocked, headers: hBlocked } = createMockRes();
    const nextBlocked = vi.fn();
    requireMdFounder(
      { user: { role: 'CAPTAIN', email: 'captain@whitecaves.com' } } as unknown as Request,
      resBlocked,
      nextBlocked as unknown as NextFunction
    );
    expect(nextBlocked).not.toHaveBeenCalled();
    expect(resBlocked.statusCode).toBe(403);
    expect(hBlocked['x-data-classification']).toBe('CONFIDENTIAL');

    const { res: resOk } = createMockRes();
    const nextOk = vi.fn();
    requireMdFounder(
      { user: { role: 'MANAGING_DIRECTOR', email: FOUNDER_EMAIL } } as unknown as Request,
      resOk,
      nextOk as unknown as NextFunction
    );
    expect(nextOk).toHaveBeenCalledTimes(1);
  });
});
