import { describe, expect, it, vi } from 'vitest';
import type { NextFunction, Request, Response } from 'express';
import {
  DATA_CLASSIFICATION_HEADER,
  enforceDataClassificationMatrix,
  requireDataClassification,
} from './dataClassification';
import { projectByClassification, resolveDataClassification } from './dataClassification.fp';

function createMockRes() {
  const headers: Record<string, string> = {};
  const json = vi.fn();
  const status = vi.fn().mockReturnValue({ json });
  const setHeader = vi.fn((key: string, val: string) => {
    headers[key] = val;
  });
  return { res: { setHeader, status, json } as unknown as Response, headers, status, json };
}

describe('requireDataClassification', () => {
  it('allows MD role and sets X-Data-Classification: CONFIDENTIAL', () => {
    const middleware = requireDataClassification('CONFIDENTIAL');
    const req = { user: { role: 'MD', id: 'MD-01' } } as unknown as Request;
    const { res, headers } = createMockRes();
    const next = vi.fn() as NextFunction;

    middleware(req, res, next);
    expect(headers[DATA_CLASSIFICATION_HEADER]).toBe('CONFIDENTIAL');
    expect(next).toHaveBeenCalledTimes(1);
  });

  it('blocks non-MD users on CONFIDENTIAL routes with 403', () => {
    const middleware = requireDataClassification('CONFIDENTIAL');
    const req = { user: { role: 'EMPLOYEE', id: 'EMP-42' } } as unknown as Request;
    const { res, headers, status, json } = createMockRes();
    const next = vi.fn() as NextFunction;

    middleware(req, res, next);
    expect(headers[DATA_CLASSIFICATION_HEADER]).toBe('CONFIDENTIAL');
    expect(status).toHaveBeenCalledWith(403);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({ ok: false, status: 'FORBIDDEN_CONFIDENTIAL' })
    );
    expect(next).not.toHaveBeenCalled();
  });
});

describe('DATA_CLASSIFICATION_MATRIX & enforceDataClassificationMatrix', () => {
  it('resolves PUBLIC for /api/health, CONFIDENTIAL for /api/sanctum, and fails closed to INTERNAL', () => {
    expect(resolveDataClassification('GET', '/api/health')).toBe('PUBLIC');
    expect(resolveDataClassification('POST', '/api/sanctum/dispatch')).toBe('CONFIDENTIAL');
    expect(resolveDataClassification('GET', '/api/unknown-route')).toBe('INTERNAL');
  });

  it('enforces matrix classification and sets X-Data-Classification header', () => {
    const middleware = enforceDataClassificationMatrix();
    const req = { method: 'GET', originalUrl: '/api/health', path: '/api/health' } as unknown as Request;
    const { res, headers } = createMockRes();
    const next = vi.fn() as NextFunction;

    middleware(req, res, next);
    expect(headers[DATA_CLASSIFICATION_HEADER]).toBe('PUBLIC');
    expect(next).toHaveBeenCalledTimes(1);
  });

  it('projects entity fields through fail-closed tier allowlist', () => {
    const deal = { id: 'D-1', title: 'Marina Villa', commissionAed: 150000, ownerPhone: '+971500000000' };
    const allowlist = {
      PUBLIC: ['id', 'title'] as const,
      INTERNAL: ['id', 'title', 'commissionAed'] as const,
      CONFIDENTIAL: ['id', 'title', 'commissionAed', 'ownerPhone'] as const,
    };

    expect(projectByClassification(deal, 'PUBLIC', allowlist)).toEqual({ id: 'D-1', title: 'Marina Villa' });
    expect(projectByClassification(deal, 'INTERNAL', allowlist)).toEqual({
      id: 'D-1',
      title: 'Marina Villa',
      commissionAed: 150000,
    });
  });
});
