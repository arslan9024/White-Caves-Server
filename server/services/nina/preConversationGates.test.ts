import { describe, expect, it, vi } from 'vitest';
import {
  validateAndNormalizeUaeJid,
  checkExistingConversationHistory,
  checkHumanTakeoverAndOptOutGate,
  checkBusinessWindowAndRateLimit,
  getGateTelemetryStats,
} from './preConversationGates.js';

describe('preConversationGates', () => {
  describe('validateAndNormalizeUaeJid', () => {
    it('passes valid 9715XXXXXXXX mobile numbers and returns JID', async () => {
      const res = await validateAndNormalizeUaeJid('+971 50 386 9886');
      expect(res.passed).toBe(true);
      expect(res.normalizedDigits).toBe('971503869886');
      expect(res.jid).toBe('971503869886@s.whatsapp.net');
    });

    it('blocks invalid phone format', async () => {
      const res = await validateAndNormalizeUaeJid('12345');
      expect(res.passed).toBe(false);
      expect(res.reason).toBe('invalid_phone_format');
    });

    it('blocks invalid UAE mobile format', async () => {
      const res = await validateAndNormalizeUaeJid('97150123991');
      expect(res.passed).toBe(false);
      expect(res.reason).toBe('invalid_uae_mobile_format');
    });

    it('blocks UAE landline with uae_landline_not_mobile', async () => {
      const res = await validateAndNormalizeUaeJid('+97148009448');
      expect(res.passed).toBe(false);
      expect(res.reason).toBe('uae_landline_not_mobile');
    });

    it('blocks group JIDs with group_or_broadcast_jid', async () => {
      const res = await validateAndNormalizeUaeJid('120363012345@g.us');
      expect(res.passed).toBe(false);
      expect(res.reason).toBe('group_or_broadcast_jid');
    });

    it('blocks empty phone with empty_phone', async () => {
      const res = await validateAndNormalizeUaeJid('   ');
      expect(res.passed).toBe(false);
      expect(res.reason).toBe('empty_phone');
    });

    it('blocks numbers not registered on WhatsApp when onWhatsAppCheck returns false', async () => {
      const res = await validateAndNormalizeUaeJid('971503869886', async () => false);
      expect(res.passed).toBe(false);
      expect(res.reason).toBe('not_registered_on_whatsapp');
    });
  });

  describe('checkExistingConversationHistory', () => {
    it('passes when inspectFn approves', async () => {
      const inspectFn = vi.fn().mockResolvedValue({ approved: true, decision: 'APPROVED' });
      const res = await checkExistingConversationHistory('971503869886', '+971505760056', inspectFn);
      expect(res.passed).toBe(true);
    });

    it('blocks when inspectFn rejects', async () => {
      const inspectFn = vi.fn().mockResolvedValue({ approved: false, decision: 'PRIOR_CONVERSATION_EXISTS' });
      const res = await checkExistingConversationHistory('971503869886', '+971505760056', inspectFn);
      expect(res.passed).toBe(false);
      expect(res.reason).toBe('PRIOR_CONVERSATION_EXISTS');
    });
  });

  describe('checkHumanTakeoverAndOptOutGate', () => {
    it('blocks when optOut is true', async () => {
      const res = await checkHumanTakeoverAndOptOutGate('971503869886', {
        optOut: true,
        checkSuppressedFn: async () => false,
      });
      expect(res.passed).toBe(false);
      expect(res.reason).toBe('opt_out_flag_true');
    });

    it('blocks when global DNC is active', async () => {
      const res = await checkHumanTakeoverAndOptOutGate('971503869886', {
        checkSuppressedFn: async () => true,
      });
      expect(res.passed).toBe(false);
      expect(res.reason).toBe('global_dnc_suppressed');
    });

    it('blocks when human replied within 30 minutes', async () => {
      const nowMs = 1_700_000_000_000;
      const res = await checkHumanTakeoverAndOptOutGate('971503869886', {
        nowMs,
        lastHumanReplyAtMs: nowMs - 10 * 60 * 1000,
        checkSuppressedFn: async () => false,
      });
      expect(res.passed).toBe(false);
      expect(res.reason).toBe('human_takeover_30m_active');
    });

    it('passes when no opt-out, no DNC, and no recent human reply', async () => {
      const nowMs = 1_700_000_000_000;
      const res = await checkHumanTakeoverAndOptOutGate('971503869886', {
        nowMs,
        lastHumanReplyAtMs: nowMs - 45 * 60 * 1000,
        checkSuppressedFn: async () => false,
      });
      expect(res.passed).toBe(true);
    });
  });

  describe('checkBusinessWindowAndRateLimit', () => {
    // 2026-12-02 (Wednesday) 10:00 UTC = 14:00 GST (inside 09:00-20:30 Dubai window)
    const validDubaiDate = new Date('2026-12-02T10:00:00Z');
    // 2026-12-02 20:00 UTC = 00:00 GST (outside 09:00-20:30 Dubai window)
    const outsideDubaiDate = new Date('2026-12-02T20:00:00Z');

    it('passes inside Dubai window and below caps', () => {
      const res = checkBusinessWindowAndRateLimit({
        now: validDubaiDate,
        simPhone: '+971505760056',
        simSentToday: 5,
        simDailyCap: 40,
        simSentThisHour: 2,
        simHourlyCap: 18,
        fleetSentToday: 20,
        fleetDailyCap: 200,
      });
      expect(res.passed).toBe(true);
    });

    it('blocks outside Dubai window', () => {
      const res = checkBusinessWindowAndRateLimit({
        now: outsideDubaiDate,
        simPhone: '+971505760056',
        simSentToday: 0,
        simDailyCap: 40,
        fleetSentToday: 0,
        fleetDailyCap: 200,
      });
      expect(res.passed).toBe(false);
      expect(res.reason).toBe('outside_dubai_window_0900_2030');
    });

    it('records gate telemetry stats', () => {
      const stats = getGateTelemetryStats();
      expect(stats.blocked).toBeGreaterThan(0);
      expect(stats.blockReasons.invalid_uae_mobile_format).toBeGreaterThan(0);
    });
  });
});
