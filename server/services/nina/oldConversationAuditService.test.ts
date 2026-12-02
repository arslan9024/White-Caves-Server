import { describe, expect, it } from 'vitest';
import {
  scoreConversationTranscript,
  runOldConversationAuditOnce,
  getOldConversationAuditStats,
} from './oldConversationAuditService.js';

describe('oldConversationAuditService', () => {
  describe('scoreConversationTranscript', () => {
    it('scores HOT intent when viewing/price keywords appear and detects unanswered client reply', () => {
      const finding = scoreConversationTranscript('971503869886', [
        { body: 'Hi, is your villa in Pacifica available?', isFromMe: true },
        { body: 'Yes, available for viewing tomorrow, 3BR, 120k AED', isFromMe: false },
      ]);
      expect(finding.intent).toBe('HOT');
      expect(finding.unansweredClientReply).toBe(true);
      expect(finding.missingPreferences).toEqual(['moveInDate']);
    });

    it('scores WARM intent when maybe/details keywords appear', () => {
      const finding = scoreConversationTranscript('971505110636', [
        { body: 'Maybe next month, send details please', isFromMe: false },
      ]);
      expect(finding.intent).toBe('WARM');
      expect(finding.unansweredClientReply).toBe(true);
      expect(finding.missingPreferences).toContain('cluster');
      expect(finding.missingPreferences).toContain('budget');
    });

    it('scores COLD intent when no intent keywords match and marks answered when last message is fromMe', () => {
      const finding = scoreConversationTranscript('971589969886', [
        { body: 'Ok noted', isFromMe: false },
        { body: 'Thank you, let us know anytime.', isFromMe: true },
      ]);
      expect(finding.intent).toBe('COLD');
      expect(finding.unansweredClientReply).toBe(false);
    });
  });

  describe('runOldConversationAuditOnce', () => {
    it('executes audit and updates getOldConversationAuditStats', () => {
      const result = runOldConversationAuditOnce();
      expect(result.lastRunAt).not.toBeNull();
      expect(result.totalAudited).toBeGreaterThanOrEqual(0);
      const cached = getOldConversationAuditStats();
      expect(cached.lastRunAt).toBe(result.lastRunAt);
    });
  });
});
