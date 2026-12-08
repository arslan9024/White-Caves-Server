import { describe, expect, it } from 'vitest';
import {
  LIFECYCLE_SUPERVISION_REGISTRY,
  getSupervisorForDomain,
  isValidChainOfCommand,
} from './lifecycleSupervisionRegistry.fp.js';

describe('lifecycleSupervisionRegistry.fp', () => {
  it('registers all 7 lifecycle domains with valid Zoe -> Nina chains of command', () => {
    expect(LIFECYCLE_SUPERVISION_REGISTRY).toHaveLength(7);
    for (const entry of LIFECYCLE_SUPERVISION_REGISTRY) {
      expect(isValidChainOfCommand(entry.chainOfCommand)).toBe(true);
    }
  });

  it('resolves Linda for CAMPAIGN_OUTREACH and Elena for DEAL_DLD_CLOSING', () => {
    expect(getSupervisorForDomain('CAMPAIGN_OUTREACH')?.supervisorName).toBe('Linda');
    expect(getSupervisorForDomain('DEAL_DLD_CLOSING')?.supervisorName).toBe('Elena');
  });
});
