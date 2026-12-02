import { describe, it, expect } from 'vitest';
import { DeadLetterQueue } from './deadLetterQueue.fp.js';

describe('deadLetterQueue.fp — Outbound Job Dead-Letter Queue', () => {
  it('enqueues failed jobs, lists them, and drains cleanly', () => {
    const dlq = new DeadLetterQueue<{ to: string }>();
    dlq.enqueue('job-1', { to: '+971501112233' }, '429_RATE_LIMIT', 3);
    expect(dlq.list()).toHaveLength(1);
    const drained = dlq.drain();
    expect(drained[0].id).toBe('job-1');
    expect(dlq.list()).toHaveLength(0);
  });
});
