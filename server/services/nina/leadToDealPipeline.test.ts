import { describe, it, expect } from 'vitest';
import {
  applyLeadPipelineEvent,
  LeadActionQueue,
  OutboundIdempotencyGuard,
  type LeadPipelineState,
} from './leadToDealPipeline.js';
import { evaluateNinaConversationRules } from './ninaConversationRules.fp.js';

describe('leadToDealPipeline & ninaConversationRules', () => {
  it('progresses from DISCOVERY to HOT_LEAD (campaign ends) and DEAL_START (deal begins)', () => {
    let state: LeadPipelineState = {
      phoneDigits: '971501234567',
      ownerName: 'Test Owner',
      cluster: 'DAMAC Hills 2',
      step: 'DISCOVERY',
      campaignFinished: false,
      leadLifecycleEnded: false,
      dealStarted: false,
      updatedAt: '2026-12-09T09:00:00Z',
    };

    state = applyLeadPipelineEvent(state, 'GREETING_DISPATCHED');
    expect(state.step).toBe('CONVERSATION_PART_A_GREETING');
    expect(state.campaignFinished).toBe(false);

    state = applyLeadPipelineEvent(state, 'ICE_BREAKER_DISPATCHED');
    expect(state.step).toBe('CONVERSATION_PART_B_ICE_BREAKER');

    state = applyLeadPipelineEvent(state, 'RENT_OR_SALE_INQUIRY_DISPATCHED');
    expect(state.step).toBe('CONVERSATION_PART_C_RENT_OR_SALE_INQUIRY');

    state = applyLeadPipelineEvent(state, 'REPLIED_AVAILABLE');
    expect(state.step).toBe('AVAILABILITY_CHECK');

    state = applyLeadPipelineEvent(state, 'PRICE_CONFIRMED');
    expect(state.step).toBe('PRICING_VERIFICATION');

    state = applyLeadPipelineEvent(state, 'DOCS_RECEIVED');
    expect(state.step).toBe('DOCS_MEDIA_INTAKE');

    state = applyLeadPipelineEvent(state, 'QUALIFIED_HOT');
    expect(state.step).toBe('HOT_LEAD');
    expect(state.campaignFinished).toBe(true);
    expect(state.dealStarted).toBe(false);

    state = applyLeadPipelineEvent(state, 'CONVERTED_TO_DEAL');
    expect(state.step).toBe('DEAL_START');
    expect(state.leadLifecycleEnded).toBe(true);
    expect(state.dealStarted).toBe(true);
  });

  it('never sends a single message twice via OutboundIdempotencyGuard', () => {
    const guard = new OutboundIdempotencyGuard();
    expect(guard.markSent('+971501234567', 'part2-greeting-v1')).toBe(true);
    expect(guard.hasSent('971501234567', 'part2-greeting-v1')).toBe(true);
    expect(guard.markSent('971501234567', 'part2-greeting-v1')).toBe(false);
    expect(guard.size()).toBe(1);
  });

  it('processes lead actions in FIFO order via LeadActionQueue', () => {
    const queue = new LeadActionQueue();
    queue.enqueue({ phoneDigits: '971500000001', event: 'GREETING_DISPATCHED' });
    queue.enqueue({ phoneDigits: '971500000002', event: 'REPLIED_AVAILABLE' });

    expect(queue.size()).toBe(2);
    expect(queue.dequeue()?.phoneDigits).toBe('971500000001');
    expect(queue.dequeue()?.phoneDigits).toBe('971500000002');
    expect(queue.size()).toBe(0);
  });

  it('enforces Nina conversation rules: blocks duplicates, DNC, quiet hours, and escalates hot leads', () => {
    const dup = evaluateNinaConversationRules({
      phoneDigits: '971501234567',
      step: 'CONVERSATION_PART_A_GREETING',
      alreadySentThisMessage: true,
      isDncSuppressed: false,
      withinQuietHours: false,
      isAuthorizedSender: true,
    });
    expect(dup.allowOutbound).toBe(false);
    expect(dup.violations).toContain('DUPLICATE_MESSAGE_BLOCKED');

    const hot = evaluateNinaConversationRules({
      phoneDigits: '971501234567',
      step: 'HOT_LEAD',
      alreadySentThisMessage: false,
      isDncSuppressed: false,
      withinQuietHours: false,
      isAuthorizedSender: true,
      inboundText: 'Yes, ready for Ejari and viewing today',
    });
    expect(hot.allowOutbound).toBe(true);
    expect(hot.escalateToHuman).toBe(true);
    expect(hot.violations).toContain('ESCALATE_TO_HUMAN_BROKER');
  });
});
