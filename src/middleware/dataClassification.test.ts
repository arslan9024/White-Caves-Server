import { describe, expect, it, vi } from 'vitest';
import type { NextFunction, Request, Response } from 'express';
import { DATA_CLASSIFICATION_HEADER, requireDataClassification } from './dataClassification';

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
