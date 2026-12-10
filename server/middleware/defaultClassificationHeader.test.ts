import { describe, it, expect, vi } from 'vitest';
import type { NextFunction, Request, Response } from 'express';
import { defaultClassificationHeader } from './defaultClassificationHeader.js';
import { CLASSIFICATION_HEADER } from './classificationGuard.js';

function createMockRes(initialHeader?: string) {
  const headers = new Map<string, string>();
  if (initialHeader) {
    headers.set(CLASSIFICATION_HEADER, initialHeader);
  }
  return {
    getHeader: (name: string) => headers.get(name),
    setHeader: (name: string, value: string) => {
      headers.set(name, value);
    },
    headers,
  } as unknown as Response & { headers: Map<string, string> };
}

describe('defaultClassificationHeader (AEG-051)', () => {
  it('sets X-Data-Classification to INTERNAL when not already set', () => {
    const req = {} as Request;
    const res = createMockRes();
    const next = vi.fn() as unknown as NextFunction;

    defaultClassificationHeader(req, res, next);

    expect(res.headers.get(CLASSIFICATION_HEADER)).toBe('INTERNAL');
    expect(next).toHaveBeenCalledTimes(1);
  });

  it('preserves existing X-Data-Classification header if already set', () => {
    const req = {} as Request;
    const res = createMockRes('CONFIDENTIAL');
    const next = vi.fn() as unknown as NextFunction;

    defaultClassificationHeader(req, res, next);

    expect(res.headers.get(CLASSIFICATION_HEADER)).toBe('CONFIDENTIAL');
    expect(next).toHaveBeenCalledTimes(1);
  });
});
