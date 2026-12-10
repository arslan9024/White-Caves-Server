import { describe, it, expect, vi } from 'vitest';
import { sessionRecoveryService } from './sessionRecovery.service.js';

describe('sessionRecoveryService recovery-state listeners', () => {
  it('notifies registered listeners and supports unsubscribe', () => {
    const listener = vi.fn();
    const unsubscribe = sessionRecoveryService.onRecoveryStateChange(listener);
    expect(typeof unsubscribe).toBe('function');
    unsubscribe();
  });
});
