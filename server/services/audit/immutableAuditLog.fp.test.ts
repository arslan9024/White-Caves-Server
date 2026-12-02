import { describe, it, expect } from 'vitest';
import { createImmutableAuditEntry } from './immutableAuditLog.fp.js';

describe('immutableAuditLog.fp', () => {
  it('masks sensitive PII fields in before/after diffs and freezes the entry', () => {
    const entry = createImmutableAuditEntry({
      id: 'audit-1',
      action: 'MD_PRIVACY_UNMASK',
      actorId: 'MD-01',
      targetId: 'lead-99',
      before: { phone: '+971501234567', priceAed: 2400000 },
      after: { phone: '+971501234567', unmaskedForSeconds: 30 },
    });

    expect(Object.isFrozen(entry)).toBe(true);
    expect(entry.immutable).toBe(true);
    expect(entry.before?.phone).toBe('+9***67');
    expect(entry.before?.priceAed).toBe(2400000);
    expect(entry.after?.unmaskedForSeconds).toBe(30);
  });
});
