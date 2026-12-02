import { describe, it, expect } from 'vitest';
import { buildDraftQueueFromUnanswered } from './auditDraftQueue.fp.js';

describe('auditDraftQueue.fp — Unanswered Replies -> Nina Draft Queue (Zero Auto-Send)', () => {
  it('queues unanswered replies with autoSend=false and PENDING_APPROVAL', () => {
    const drafts = buildDraftQueueFromUnanswered([{ phone: '+971501112233', cluster: 'Pacifica' }]);
    expect(drafts).toHaveLength(1);
    expect(drafts[0].autoSend).toBe(false);
    expect(drafts[0].status).toBe('PENDING_APPROVAL');
    expect(drafts[0].suggestedReply).toContain('Pacifica');
  });
});
