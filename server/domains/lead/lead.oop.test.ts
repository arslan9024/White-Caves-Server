import { describe, it, expect } from 'vitest';
import { LeadAggregate } from './lead.oop';

describe('LeadAggregate', () => {
  it('extracts E.164 from @lid, @uid, and @c.us JIDs', () => {
    expect(LeadAggregate.extractDigitsFromJid('971501234567@c.us')).toBe('+971501234567');
    expect(LeadAggregate.extractDigitsFromJid('971501234567@lid')).toBe('+971501234567');
    expect(LeadAggregate.extractDigitsFromJid('971501234567@uid')).toBe('+971501234567');
    expect(LeadAggregate.extractDigitsFromJid('invalid')).toBeNull();
  });

  it('progresses ICE_COLD -> COLD -> WARM -> HOT', () => {
    const agg = new LeadAggregate({
      leadId: 'L-1',
      canonicalE164: null,
      whatsappJid: '971501234567@c.us',
      temperature: 'ICE_COLD',
      role: 'UNKNOWN',
      assignedAgent: 'DIANA',
    });

    agg.bindResolvedE164('+971501234567');
    expect(agg.recordGreetingSent().temperature).toBe('COLD');
    const warm = agg.classifyReply('BUYER');
    expect(warm.temperature).toBe('WARM');
    expect(warm.assignedAgent).toBe('NINA');
    expect(agg.markQualified().temperature).toBe('HOT');
  });
});
