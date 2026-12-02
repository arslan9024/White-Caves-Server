import { describe, it, expect } from 'vitest';
import { exportAuditFindingsToCsv } from './auditCsvExport.fp.js';

describe('auditCsvExport.fp — Old-Conversation Audit CSV Export', () => {
  it('exports audit rows to RFC-4180 CSV', () => {
    const csv = exportAuditFindingsToCsv([
      { phone: '+971501112233', cluster: 'Pacifica', status: 'UNANSWERED', lastMessageAt: '2026-12-01T10:00:00Z' },
    ]);
    expect(csv).toContain('phone,cluster,status,lastMessageAt');
    expect(csv).toContain('"+971501112233","Pacifica","UNANSWERED","2026-12-01T10:00:00Z"');
  });
});
