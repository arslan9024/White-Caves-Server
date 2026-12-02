import { describe, it, expect } from 'vitest';
import { shouldSoftDeleteInactiveLead } from './pdplRetention.fp.js';

describe('pdplRetention.fp — UAE PDPL / GDPR Inactive Lead Retention', () => {
  const now = new Date('2026-12-01T00:00:00Z');

  it('flags leads inactive beyond retentionDays for soft-delete', () => {
    expect(shouldSoftDeleteInactiveLead('2025-10-01T00:00:00Z', 365, now)).toBe(true);
    expect(shouldSoftDeleteInactiveLead('2026-10-01T00:00:00Z', 365, now)).toBe(false);
  });
});
