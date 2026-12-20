// server/services/campaigns/campaignStateMachine.fp.ts (Pure FP - AEG-046, <350 lines - AEG-042)

export type CampaignPartState =
  | 'DRAFT'
  | 'QUEUED'
  | 'RUNNING'
  | 'PAUSED'
  | 'BLOCKED'
  | 'FAILED'
  | 'COMPLETED';

export type CampaignPartAction =
  | { type: 'QUEUE' }
  | { type: 'START' }
  | { type: 'PAUSE'; reason?: string }
  | { type: 'RESUME' }
  | { type: 'THROTTLE'; reason: string }
  | { type: 'UNBLOCK' }
  | { type: 'FAIL'; reason: string }
  | { type: 'RETRY' }
  | { type: 'COMPLETE' };

export interface CampaignPartContext {
  campaignId: string;
  area: string;
  partNumber: number;
  state: CampaignPartState;
  retryCount: number;
  blockedReason: string | null;
  failureReason: string | null;
  updatedAt: string;
}

export interface CampaignPartAuditEvent {
  campaignId: string;
  area: string;
  partNumber: number;
  fromState: CampaignPartState;
  toState: CampaignPartState;
  action: CampaignPartAction['type'];
  reason: string | null;
  timestamp: string;
}

export type TransitionResult =
  | {
      ok: true;
      context: CampaignPartContext;
      audit: CampaignPartAuditEvent;
      triggerNextPart: boolean;
    }
  | {
      ok: false;
      error: string;
      context: CampaignPartContext;
    };

export function createInitialCampaignPart(params: {
  campaignId: string;
  area: string;
  partNumber: number;
  now?: string;
}): CampaignPartContext {
  return {
    campaignId: params.campaignId,
    area: params.area,
    partNumber: params.partNumber,
    state: 'DRAFT',
    retryCount: 0,
    blockedReason: null,
    failureReason: null,
    updatedAt: params.now ?? new Date(0).toISOString(),
  };
}

export function transitionCampaignPart(
  ctx: CampaignPartContext,
  action: CampaignPartAction,
  now: string = new Date(0).toISOString()
): TransitionResult {
  const fail = (error: string): TransitionResult => ({
    ok: false,
    error,
    context: ctx,
  });

  const succeed = (
    toState: CampaignPartState,
    patch: Partial<CampaignPartContext> = {},
    reason: string | null = null,
    triggerNextPart = false
  ): TransitionResult => ({
    ok: true,
    context: {
      ...ctx,
      ...patch,
      state: toState,
      updatedAt: now,
    },
    audit: {
      campaignId: ctx.campaignId,
      area: ctx.area,
      partNumber: ctx.partNumber,
      fromState: ctx.state,
      toState,
      action: action.type,
      reason,
      timestamp: now,
    },
    triggerNextPart,
  });

  switch (action.type) {
    case 'QUEUE':
      if (ctx.state !== 'DRAFT') {
        return fail(`Invalid transition: ${ctx.state} -> QUEUED`);
      }
      return succeed('QUEUED');

    case 'START':
      if (ctx.state !== 'DRAFT' && ctx.state !== 'QUEUED') {
        return fail(`Invalid transition: ${ctx.state} -> RUNNING via START`);
      }
      return succeed('RUNNING', { blockedReason: null, failureReason: null });

    case 'PAUSE':
      if (ctx.state !== 'RUNNING') {
        return fail(`Invalid transition: ${ctx.state} -> PAUSED`);
      }
      return succeed('PAUSED', {}, action.reason ?? null);

    case 'RESUME':
      if (ctx.state !== 'PAUSED') {
        return fail(`Invalid transition: ${ctx.state} -> RUNNING via RESUME`);
      }
      return succeed('RUNNING');

    case 'THROTTLE':
      if (ctx.state !== 'RUNNING') {
        return fail(`Invalid transition: ${ctx.state} -> BLOCKED`);
      }
      return succeed('BLOCKED', { blockedReason: action.reason }, action.reason);

    case 'UNBLOCK':
      if (ctx.state !== 'BLOCKED') {
        return fail(`Invalid transition: ${ctx.state} -> QUEUED via UNBLOCK`);
      }
      return succeed('QUEUED', { blockedReason: null });

    case 'FAIL':
      if (ctx.state !== 'RUNNING' && ctx.state !== 'QUEUED') {
        return fail(`Invalid transition: ${ctx.state} -> FAILED`);
      }
      return succeed(
        'FAILED',
        { failureReason: action.reason, retryCount: ctx.retryCount + 1 },
        action.reason
      );

    case 'RETRY':
      if (ctx.state !== 'FAILED') {
        return fail(`Invalid transition: ${ctx.state} -> QUEUED via RETRY`);
      }
      return succeed('QUEUED', { failureReason: null });

    case 'COMPLETE':
      if (ctx.state !== 'RUNNING') {
        return fail(`Invalid transition: ${ctx.state} -> COMPLETED`);
      }
      return succeed('COMPLETED', { blockedReason: null, failureReason: null }, null, true);
  }
}
