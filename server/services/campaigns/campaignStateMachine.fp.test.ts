import { describe, expect, it } from 'vitest';
import {
  createInitialCampaignPart,
  transitionCampaignPart,
} from './campaignStateMachine.fp.js';

describe('campaignStateMachine.fp — 7-State Campaign Part Execution', () => {
  it('supports DRAFT -> QUEUED -> RUNNING -> PAUSED -> RUNNING -> COMPLETED', () => {
    let ctx = createInitialCampaignPart({
      campaignId: 'camp-marina-1',
      area: 'Dubai Marina',
      partNumber: 8,
      now: '2026-12-08T10:00:00Z',
    });
    expect(ctx.state).toBe('DRAFT');

    const q = transitionCampaignPart(ctx, { type: 'QUEUE' }, '2026-12-08T10:01:00Z');
    expect(q.ok).toBe(true);
    if (!q.ok) return;
    ctx = q.context;
    expect(ctx.state).toBe('QUEUED');

    const s = transitionCampaignPart(ctx, { type: 'START' }, '2026-12-08T10:02:00Z');
    expect(s.ok).toBe(true);
    if (!s.ok) return;
    ctx = s.context;
    expect(ctx.state).toBe('RUNNING');

    const p = transitionCampaignPart(ctx, { type: 'PAUSE', reason: 'Manual pause' });
    expect(p.ok).toBe(true);
    if (!p.ok) return;
    ctx = p.context;
    expect(ctx.state).toBe('PAUSED');

    const r = transitionCampaignPart(ctx, { type: 'RESUME' });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    ctx = r.context;
    expect(ctx.state).toBe('RUNNING');

    const c = transitionCampaignPart(ctx, { type: 'COMPLETE' });
    expect(c.ok).toBe(true);
    if (!c.ok) return;
    expect(c.context.state).toBe('COMPLETED');
    expect(c.triggerNextPart).toBe(true);
    expect(c.audit.fromState).toBe('RUNNING');
    expect(c.audit.toState).toBe('COMPLETED');
  });

  it('handles THROTTLE -> BLOCKED -> UNBLOCK -> QUEUED and FAIL -> RETRY', () => {
    let ctx = createInitialCampaignPart({
      campaignId: 'camp-dh2',
      area: 'DAMAC Hills 2',
      partNumber: 9,
    });
    const started = transitionCampaignPart(ctx, { type: 'START' });
    expect(started.ok).toBe(true);
    if (!started.ok) return;
    ctx = started.context;

    const throttled = transitionCampaignPart(ctx, {
      type: 'THROTTLE',
      reason: 'OUTSIDE_DUBAI_OUTREACH_WINDOW',
    });
    expect(throttled.ok).toBe(true);
    if (!throttled.ok) return;
    expect(throttled.context.state).toBe('BLOCKED');
    expect(throttled.context.blockedReason).toBe('OUTSIDE_DUBAI_OUTREACH_WINDOW');

    const unblocked = transitionCampaignPart(throttled.context, { type: 'UNBLOCK' });
    expect(unblocked.ok).toBe(true);
    if (!unblocked.ok) return;
    expect(unblocked.context.state).toBe('QUEUED');

    const failed = transitionCampaignPart(unblocked.context, {
      type: 'FAIL',
      reason: 'SIM_DISCONNECTED',
    });
    expect(failed.ok).toBe(true);
    if (!failed.ok) return;
    expect(failed.context.state).toBe('FAILED');
    expect(failed.context.retryCount).toBe(1);

    const retried = transitionCampaignPart(failed.context, { type: 'RETRY' });
    expect(retried.ok).toBe(true);
    if (!retried.ok) return;
    expect(retried.context.state).toBe('QUEUED');
    expect(retried.context.failureReason).toBeNull();
  });

  it('rejects invalid state jumps such as DRAFT -> COMPLETED', () => {
    const ctx = createInitialCampaignPart({
      campaignId: 'camp-jvc',
      area: 'JVC',
      partNumber: 1,
    });
    const res = transitionCampaignPart(ctx, { type: 'COMPLETE' });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error).toContain('Invalid transition: DRAFT -> COMPLETED');
      expect(res.context.state).toBe('DRAFT');
    }
  });
});
