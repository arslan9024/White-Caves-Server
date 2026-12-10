import { describe, it, expect } from 'vitest';
import { simulatePreSendReaction } from './preSendSimulator.fp.js';
import { scoreMicroIntent } from './microIntentScorer.fp.js';
import { stitchCrossChannelMemory } from './crossChannelMemoryStitcher.fp.js';

describe('Nina Predictive Conversation Analysis', () => {
  it('detects cheque friction for FOUR_CHEQUE_TENANT when proposing 1 cheque only', () => {
    const res = simulatePreSendReaction({
      leadArchetype: 'FOUR_CHEQUE_TENANT',
      proposedMessage: 'This villa is strictly 1 cheque only, non-negotiable.',
      sendHourUtc: 10,
    });
    expect(res.predictedReaction).toBe('PRICE_OR_CHEQUE_FRICTION');
    expect(res.adjustments.length).toBeGreaterThan(0);
  });

  it('approves and boosts engagement for CASH_INVESTOR with ROI & service charge terms', () => {
    const res = simulatePreSendReaction({
      leadArchetype: 'CASH_INVESTOR',
      proposedMessage: 'Net yield is 7.2% after service charge; ready for Form F cash offer.',
      sendHourUtc: 10,
    });
    expect(res.predictedReaction).toBe('POSITIVE_ENGAGEMENT');
    expect(res.recommendedTone).toBe('DATA_DRIVEN_INVESTOR');
    expect(res.engagementProbability).toBeGreaterThanOrEqual(65);
  });

  it('flags HOT_READY and escalates when latency accelerates and service charge + Ejari are asked', () => {
    const report = scoreMicroIntent([
      { body: 'Send me details', responseLatencyMinutes: 120 },
      { body: 'What is the service charge and can we do Ejari this week?', responseLatencyMinutes: 15 },
    ]);
    expect(report.tier).toBe('HOT_READY');
    expect(report.escalateToSeniorCloser).toBe(true);
    expect(report.signals).toContain('RESPONSE_LATENCY_ACCELERATED');
    expect(report.signals).toContain('SERVICE_CHARGE_INQUIRY');
    expect(report.signals).toContain('STATUTORY_READINESS_MENTIONED');
  });

  it('stitches WhatsApp, Email, and Voice events chronologically and tracks channel switches', () => {
    const timeline = stitchCrossChannelMemory('lead-123', [
      {
        id: 'e2',
        channel: 'EMAIL',
        direction: 'OUTBOUND',
        body: 'Attached is the floor plan.',
        timestamp: '2026-12-10T10:00:00Z',
      },
      {
        id: 'e1',
        channel: 'WHATSAPP',
        direction: 'INBOUND',
        body: 'Hi, is the 3BR in DH2 still available?',
        timestamp: '2026-12-10T09:00:00Z',
      },
      {
        id: 'e3',
        channel: 'VOICE_TRANSCRIPT',
        direction: 'INBOUND',
        body: 'Let us schedule a viewing tomorrow.',
        timestamp: '2026-12-10T11:00:00Z',
      },
    ]);

    expect(timeline.totalTurns).toBe(3);
    expect(timeline.events.map((e) => e.id)).toEqual(['e1', 'e2', 'e3']);
    expect(timeline.channelSwitchCount).toBe(2);
    expect(timeline.lastChannel).toBe('VOICE_TRANSCRIPT');
  });
});
