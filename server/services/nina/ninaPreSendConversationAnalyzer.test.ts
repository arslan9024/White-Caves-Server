import { describe, it, expect } from 'vitest';
import { analyzeConversationThreads } from './ninaPreSendConversationAnalyzer.js';

describe('ninaPreSendConversationAnalyzer — Live Chat History Decision Gate', () => {
  const nowMs = Date.parse('2026-11-30T08:00:00.000Z');
  const daysAgo = (d: number) => new Date(nowMs - d * 86_400_000);

  it('blocks and triggers global DNC when owner previously replied "stop" on ANY line (e.g. +971557045588)', () => {
    const res = analyzeConversationThreads(
      [
        { simPhone: '+971505760056', messages: [] },
        {
          simPhone: '+971589969886',
          messages: [
            { body: 'Hi, is your DH2 villa available?', isFromMe: true, timestamp: daysAgo(90) },
            { body: 'Please stop messaging me, not interested', isFromMe: false, timestamp: daysAgo(89) },
          ],
        },
      ],
      '+971505760056',
      nowMs
    );

    expect(res.approved).toBe(false);
    expect(res.decision).toBe('BLOCK_DNC_OPT_OUT');
    expect(res.shouldSuppressGlobally).toBe(true);
    expect(res.matchedPhrase?.toLowerCase()).toContain('stop');
  });

  it('blocks Arabic stop/sold replies and triggers global DNC', () => {
    const res = analyzeConversationThreads(
      [
        {
          simPhone: '+971505110636',
          messages: [{ body: 'توقف عن الإرسال بعت الفيلا', isFromMe: false, timestamp: daysAgo(60) }],
        },
      ],
      '+971505760056',
      nowMs
    );

    expect(res.approved).toBe(false);
    expect(res.decision).toBe('BLOCK_DNC_OPT_OUT');
    expect(res.shouldSuppressGlobally).toBe(true);
  });

  it('blocks recently rented / tenanted owners within 180 days without permanent DNC', () => {
    const res = analyzeConversationThreads(
      [
        {
          simPhone: '+971563616136',
          messages: [{ body: 'Sorry already rented out last month', isFromMe: false, timestamp: daysAgo(30) }],
        },
      ],
      '+971563616136',
      nowMs
    );

    expect(res.approved).toBe(false);
    expect(res.decision).toBe('BLOCK_ALREADY_RENTED_OR_OCCUPIED');
    expect(res.shouldSuppressGlobally).toBe(false);
  });

  it('blocks if we already sent an outbound message within the 14-day cooldown', () => {
    const res = analyzeConversationThreads(
      [
        {
          simPhone: '+971505760056',
          messages: [{ body: 'Hi, checking on your villa', isFromMe: true, timestamp: daysAgo(5) }],
        },
      ],
      '+971505760056',
      nowMs
    );

    expect(res.approved).toBe(false);
    expect(res.decision).toBe('BLOCK_RECENT_CONTACT_COOLDOWN');
  });

  it('approves older polite conversation (>14d ago) and locks affinity to the historic SIM', () => {
    const res = analyzeConversationThreads(
      [
        { simPhone: '+971505760056', messages: [] },
        {
          simPhone: '+971589969886',
          messages: [
            { body: 'Hello, checking availability', isFromMe: true, timestamp: daysAgo(65) },
            { body: 'Check back with me in November', isFromMe: false, timestamp: daysAgo(64) },
          ],
        },
      ],
      '+971505760056',
      nowMs
    );

    expect(res.approved).toBe(true);
    expect(res.decision).toBe('APPROVE_SEND');
    expect(res.recommendedSenderSim).toBe('+971589969886');
  });

  it('approves brand-new clean prospect on Primary Master', () => {
    const res = analyzeConversationThreads(
      [
        { simPhone: '+971505760056', messages: [] },
        { simPhone: '+971589969886', messages: [] },
      ],
      '+971505760056',
      nowMs
    );

    expect(res.approved).toBe(true);
    expect(res.recommendedSenderSim).toBe('+971505760056');
    expect(res.totalPriorMessages).toBe(0);
  });

  it('ignores empty-body WhatsApp system/encryption banners (does NOT false-trigger 0d cooldown)', () => {
    const res = analyzeConversationThreads(
      [
        {
          simPhone: '+971505760056',
          messages: [{ body: '', isFromMe: false, timestamp: new Date(nowMs) }],
        },
      ],
      '+971505760056',
      nowMs
    );

    expect(res.approved).toBe(true);
    expect(res.decision).toBe('APPROVE_SEND');
    expect(res.totalPriorMessages).toBe(0);
  });
});
