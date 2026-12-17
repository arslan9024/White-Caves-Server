import { describe, expect, it } from 'vitest';
import {
  AgentCommandRouterService,
  maskSensitiveText,
} from '../agentCommandRouter.service.js';

describe('AgentCommandRouterService', () => {
  const router = new AgentCommandRouterService();

  it('resolves registered agents and masks sensitive phone/unit numbers', () => {
    const res = router.routeChat({
      agentSlug: 'diana',
      message: 'Check +971501230056 and UNIT-AB1234',
      now: new Date('2026-12-17T06:00:00Z'), // 10:00 GST
    });
    expect(res.agentName).toBe('Diana');
    expect(res.replyText).toContain('***0056');
    expect(res.replyText).not.toContain('971501230056');
  });

  it('requires [Y/N] confirmation for outbound messages and queues during GST off-hours', () => {
    const offHours = new Date('2026-12-17T18:00:00Z'); // 22:00 GST (off-hours)
    const promptRes = router.routeChat({
      agentSlug: 'linda',
      message: 'send whatsapp follow up to lead',
      confirmed: false,
      now: offHours,
    });
    expect(promptRes.proposedAction?.requiresConfirmation).toBe(true);
    expect(promptRes.proposedAction?.scheduleStatus).toBe('QUEUED_NEXT_GST_WINDOW');

    const confirmedRes = router.routeChat({
      agentSlug: 'linda',
      message: 'send whatsapp follow up to lead',
      confirmed: true,
      now: offHours,
    });
    expect(confirmedRes.proposedAction?.requiresConfirmation).toBe(false);
    expect(confirmedRes.replyText).toContain('Queued for next valid GST window');
  });

  it('masks E.164 numbers via maskSensitiveText', () => {
    expect(maskSensitiveText('Call +971559870056 now')).toBe('Call ***0056 now');
  });
});
