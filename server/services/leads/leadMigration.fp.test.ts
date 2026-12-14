import { describe, expect, it } from 'vitest';
import {
  deduplicateHistoricalLeads,
  normalizeHistoricalLead,
  normalizeUaePhone,
} from './leadMigration.fp.js';

describe('leadMigration.fp', () => {
  it('normalizes UAE phone numbers to E.164', () => {
    expect(normalizeUaePhone('050 386 9886')).toBe('+971503869886');
    expect(normalizeUaePhone('971503869886')).toBe('+971503869886');
    expect(normalizeUaePhone('503869886')).toBe('+971503869886');
  });

  it('deduplicates contacts by normalized phone and merges roles/tags', () => {
    const deduped = deduplicateHistoricalLeads([
      {
        name: 'Ali Hassan',
        phone: '050-123-4567',
        role: 'TENANT',
        budgetAed: '95,000',
        cluster: 'Amargo',
      },
      {
        name: 'Ali Hassan',
        phone: '+971501234567',
        role: 'BUYER',
        email: 'ALI@example.com',
        cluster: 'Amargo',
      },
    ]);

    expect(deduped).toHaveLength(1);
    expect(deduped[0].roles).toEqual(['TENANT', 'BUYER']);
    expect(deduped[0].email).toBe('ali@example.com');
    expect(deduped[0].tags).toContain('cluster:amargo');
    expect(deduped[0].budget).toBe(95000);
  });

  it('defaults unknown roles to OTHER', () => {
    const norm = normalizeHistoricalLead({ name: 'Test', role: 'UNKNOWN' });
    expect(norm.roles).toEqual(['OTHER']);
  });
});
