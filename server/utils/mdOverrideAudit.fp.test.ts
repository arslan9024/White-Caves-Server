import { describe, it, expect } from 'vitest';
import { buildMdOverrideAudit } from './mdOverrideAudit.fp.js';

describe('mdOverrideAudit.fp — Financial & Commission Override Audit', () => {
  it('builds a structured audit entry for MD commission split overrides', () => {
    const entry = buildMdOverrideAudit('MD-01', 'deal-99', 60, 75, 'Top closer bonus');
    expect(entry.actorId).toBe('MD-01');
    expect(entry.dealId).toBe('deal-99');
    expect(entry.previousSplitPct).toBe(60);
    expect(entry.newSplitPct).toBe(75);
    expect(entry.reason).toBe('Top closer bonus');
    expect(entry.timestamp).toBeTruthy();
  });
});
