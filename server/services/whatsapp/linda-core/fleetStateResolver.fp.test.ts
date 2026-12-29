import { describe, it, expect } from 'vitest';
import { resolveReconnectDecision } from './fleetStateResolver.fp.js';

describe('fleetStateResolver.fp', () => {
  const baseInput = {
    maskedPhone: '***0056',
    currentStatus: 'DISCONNECTED' as const,
    hasLocalAuthDir: false,
    verifiedSnapshots: 0,
    cooldownUntilMs: null,
    nowMs: 1_700_000_000_000,
    isLockHeld: false,
  };

  it('skips when single-flight lock is held', () => {
    const res = resolveReconnectDecision({ ...baseInput, isLockHeld: true });
    expect(res.action).toBe('SKIP_LOCKED');
    expect(res.needsPairing).toBe(false);
    expect(res.reason).toContain('***0056');
  });

  it('skips when cooldown is active', () => {
    const res = resolveReconnectDecision({
      ...baseInput,
      cooldownUntilMs: baseInput.nowMs + 60_000,
    });
    expect(res.action).toBe('SKIP_COOLDOWN');
    expect(res.needsPairing).toBe(false);
  });

  it('boots local when LocalAuth directory exists', () => {
    const res = resolveReconnectDecision({ ...baseInput, hasLocalAuthDir: true });
    expect(res.action).toBe('BOOT_LOCAL');
    expect(res.nextStatus).toBe('RECOVERING');
    expect(res.needsPairing).toBe(false);
  });

  it('restores from vault when no LocalAuth but verified snapshots exist', () => {
    const res = resolveReconnectDecision({ ...baseInput, verifiedSnapshots: 2 });
    expect(res.action).toBe('RESTORE_VAULT');
    expect(res.nextStatus).toBe('RECOVERING');
    expect(res.needsPairing).toBe(false);
  });

  it('escalates to NEEDS_PAIRING when neither LocalAuth nor vault exists', () => {
    const res = resolveReconnectDecision(baseInput);
    expect(res.action).toBe('ESCALATE_PAIRING');
    expect(res.nextStatus).toBe('NEEDS_PAIRING');
    expect(res.needsPairing).toBe(true);
  });
});
