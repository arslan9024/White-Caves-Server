import { describe, it, expect, vi } from 'vitest';
import { measurePrismaQuery } from './prismaSlowQuery.js';

describe('measurePrismaQuery (V7 Point 97)', () => {
  it('does not log when query completes below threshold', async () => {
    const onSlowQuery = vi.fn();
    const result = await measurePrismaQuery(
      'findMany',
      async () => ['ok'],
      { model: 'Lead', thresholdMs: 500, onSlowQuery }
    );

    expect(result).toEqual(['ok']);
    expect(onSlowQuery).not.toHaveBeenCalled();
  });

  it('invokes onSlowQuery when query exceeds threshold', async () => {
    const onSlowQuery = vi.fn();
    const result = await measurePrismaQuery(
      'findMany',
      async () => {
        await new Promise((r) => setTimeout(r, 25));
        return [1, 2];
      },
      { model: 'Property', thresholdMs: 10, onSlowQuery }
    );

    expect(result).toEqual([1, 2]);
    expect(onSlowQuery).toHaveBeenCalledTimes(1);
    expect(onSlowQuery.mock.calls[0][0]).toMatchObject({
      model: 'Property',
      operation: 'findMany',
      thresholdMs: 10,
    });
    expect(onSlowQuery.mock.calls[0][0].durationMs).toBeGreaterThanOrEqual(10);
  });
});
