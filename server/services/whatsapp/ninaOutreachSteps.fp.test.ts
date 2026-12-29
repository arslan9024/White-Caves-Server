import { describe, it, expect } from 'vitest';
import {
  classifyFleetContactHistory,
  normalizeFleetJid,
  resolveNextOutreachStep,
} from './ninaOutreachSteps.fp';

describe('ninaOutreachSteps.fp', () => {
  it('normalizes UAE phone and JID formats into canonical E.164 key', () => {
    expect(normalizeFleetJid('+971 50 123 4567')).toBe('971501234567');
    expect(normalizeFleetJid('00971501234567@c.us')).toBe('971501234567');
    expect(normalizeFleetJid('0501234567@s.whatsapp.net')).toBe('971501234567');
  });

  it('classifies NEVER_CONTACTED vs PREVIOUSLY_CONTACTED across fleet SIMs', () => {
    expect(classifyFleetContactHistory([]).relationship).toBe('NEVER_CONTACTED');
    const returning = classifyFleetContactHistory([
      { phoneDigits: '971501111111', lastContactAtIso: '2026-12-10T10:00:00Z', messageCount: 2 },
      { phoneDigits: '971502222222', lastContactAtIso: '2026-12-12T10:00:00Z', messageCount: 1 },
    ]);
    expect(returning.relationship).toBe('PREVIOUSLY_CONTACTED');
    expect(returning.priorSimCount).toBe(2);
  });

  it('enforces 3-step reply gate: Step 1 -> Step 2 -> BLOCKED until reply -> Step 3', () => {
    const step1 = resolveNextOutreachStep({
      stage: 'NONE',
      inboundReplyCount: 0,
      relationship: 'NEVER_CONTACTED',
      clusterName: 'DAMAC Hills 2',
      intent: 'RENT',
    });
    expect(step1.step).toBe('STEP_1_GREETING');
    expect(step1.messageText).not.toContain('rent');

    const step2 = resolveNextOutreachStep({
      stage: 'GREETING_SENT',
      inboundReplyCount: 0,
      relationship: 'NEVER_CONTACTED',
      clusterName: 'DAMAC Hills 2',
      intent: 'RENT',
    });
    expect(step2.step).toBe('STEP_2_ICEBREAKER');

    const blocked = resolveNextOutreachStep({
      stage: 'ICEBREAKER_SENT',
      inboundReplyCount: 0,
      relationship: 'NEVER_CONTACTED',
      clusterName: 'DAMAC Hills 2',
      intent: 'RENT',
    });
    expect(blocked.blocked).toBe(true);
    expect(blocked.step).toBe('AWAITING_CLIENT_REPLY');

    const step3 = resolveNextOutreachStep({
      stage: 'ICEBREAKER_SENT',
      inboundReplyCount: 1,
      relationship: 'NEVER_CONTACTED',
      clusterName: 'DAMAC Hills 2',
      intent: 'RENT',
    });
    expect(step3.blocked).toBe(false);
    expect(step3.step).toBe('STEP_3_INQUIRY_READY');
  });
});
