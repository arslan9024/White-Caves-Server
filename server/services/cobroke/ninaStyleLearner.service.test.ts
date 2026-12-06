import { describe, it, expect } from 'vitest';
import {
  analyzeConversationStyles,
  classifyMessageLeadType,
  formatOutreachWithLearnedStyle,
} from './ninaStyleLearner.service.js';

describe('ninaStyleLearner.service', () => {
  it('classifies messages into LANDLORD, SELLER, TENANT, BUYER', () => {
    expect(classifyMessageLeadType('I have a 3BR villa for rent, 4 cheques')).toBe('TENANT');
    expect(classifyMessageLeadType('Cash buyer looking for Claret townhouse')).toBe('BUYER');
    expect(classifyMessageLeadType('Owner selling unit in Vardon, asking price 1.4M')).toBe('SELLER');
    expect(classifyMessageLeadType('Villa 42 in Albizia')).toBe('LANDLORD');
  });

  it('learns top greeting per leadType from historical messages', () => {
    const profile = analyzeConversationStyles([
      { body: 'Salam Ali, checking your villa in Vardon' },
      { body: 'Salam Ahmed, checking your unit in Claret' },
      { body: 'Hello Sara, we have a tenant for 4 cheques' },
    ]);
    expect(profile.totalMessagesAnalyzed).toBe(3);
    expect(profile.byLeadType.LANDLORD.sampleCount).toBe(2);
    expect(profile.byLeadType.LANDLORD.topGreeting).toContain('Salam');
    expect(profile.byLeadType.TENANT.sampleCount).toBe(1);
  });

  it('formats outreach message tailored to leadType', () => {
    const msg = formatOutreachWithLearnedStyle('BUYER', 'Omar', 'Claret');
    expect(msg).toContain('Omar');
    expect(msg).toContain('Claret');
    expect(msg).toContain('purchase inquiry');
  });
});
