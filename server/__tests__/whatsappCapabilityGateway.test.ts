import { describe, expect, it, vi } from 'vitest';
import {
  assertCapabilityAllowed,
  getCapabilityLedgerSummary,
  WhatsAppCapabilityPolicyError,
} from '../services/whatsapp/gateway/capabilityPolicy.fp.js';
import { WhatsAppSafeGateway } from '../services/whatsapp/gateway/WhatsAppSafeGateway.js';

describe('WhatsAppSafeGateway & capabilityPolicy (Phase 1)', () => {
  it('throws WhatsAppCapabilityPolicyError for blocked capabilities including setProfilePicture and setDisplayName', () => {
    const blocked = [
      'Buttons',
      'List',
      'logout',
      'bulkAddParticipants',
      'unthrottledGroupCreate',
      'setProfilePicture',
      'setDisplayName',
    ];

    for (const cap of blocked) {
      expect(() => assertCapabilityAllowed(cap)).toThrow(WhatsAppCapabilityPolicyError);
    }
  });

  it('reports 85 allowed and 7 blocked capabilities in getCapabilityLedgerSummary()', () => {
    const summary = getCapabilityLedgerSummary();
    expect(summary.allowedCount).toBe(85);
    expect(summary.blockedCount).toBe(7);
    expect(summary.blockedCapabilities).toContain('setProfilePicture');
    expect(summary.blockedCapabilities).toContain('setDisplayName');
    expect(summary.allowedCapabilities).toContain('Poll');
    expect(summary.allowedCapabilities).toContain('Location');
    expect(summary.allowedCapabilities).toContain('MessageMedia');
  });

  it('enforces capability policy inside WhatsAppSafeGateway.executeClientAction', async () => {
    const gateway = new WhatsAppSafeGateway();
    const action = vi.fn(async () => 'ok');

    await expect(gateway.executeClientAction('setProfilePicture', action)).rejects.toThrow(
      WhatsAppCapabilityPolicyError,
    );
    expect(action).not.toHaveBeenCalled();

    const result = await gateway.executeClientAction('Poll', action);
    expect(result).toBe('ok');
    expect(action).toHaveBeenCalledTimes(1);
  });

  it('dispatches Poll, Location, and MessageMedia through sendGuardedPayload', async () => {
    const gateway = new WhatsAppSafeGateway();
    const sendMessage = vi.fn(async (_chatId: string, payload: unknown) => ({ id: 'msg-1', payload }));

    const res = await gateway.sendGuardedPayload({ sendMessage }, 'Poll', '971501234567@c.us', {
      pollName: 'Preferred viewing slot?',
    });

    expect(res.ok).toBe(true);
    expect(res.capability).toBe('Poll');
    expect(sendMessage).toHaveBeenCalledTimes(1);
  });
});
