import { describe, it, expect } from 'vitest';
import {
  resolveDh2ClusterCode,
  OFFICIAL_DAMAC_PMS_CODES,
  BROKER_WHATSAPP_SLANG_AND_TYPOS,
} from './dh2ClusterCodeDictionaries';
import { parseLeadsFromPartnerChat } from './ninaAgentIntelExtractor.fp';

describe('DH2 Cluster Code Dictionaries (Official DAMAC vs Broker Slang/Typos)', () => {
  it('correctly identifies Official DAMAC 3-letter PMS codes with 0.99 confidence', () => {
    const vrd = resolveDh2ClusterCode('VRD');
    expect(vrd).not.toBeNull();
    expect(vrd?.canonicalName).toBe('VARDON');
    expect(vrd?.source).toBe('OFFICIAL_DAMAC_PMS');
    expect(vrd?.confidence).toBe(0.99);

    const pac = resolveDh2ClusterCode('PAC');
    expect(pac?.canonicalName).toBe('PACIFICA');
    expect(pac?.source).toBe('OFFICIAL_DAMAC_PMS');

    const alb = resolveDh2ClusterCode('ALB');
    expect(alb?.canonicalName).toBe('ALBIZIA');
    expect(alb?.source).toBe('OFFICIAL_DAMAC_PMS');
  });

  it('correctly recognizes broker WhatsApp abbreviations and intentional/unintentional typos', () => {
    // 4-letter or typos
    const vrdn = resolveDh2ClusterCode('VRDN');
    expect(vrdn?.canonicalName).toBe('VARDON');
    expect(vrdn?.source).toBe('BROKER_SLANG_OR_TYPO');
    expect(vrdn?.confidence).toBe(0.92);

    const caml = resolveDh2ClusterCode('CAML');
    expect(caml?.canonicalName).toBe('CAMELIA');
    expect(caml?.source).toBe('BROKER_SLANG_OR_TYPO');

    const albz = resolveDh2ClusterCode('ALBZ');
    expect(albz?.canonicalName).toBe('ALBIZIA');
    expect(albz?.source).toBe('BROKER_SLANG_OR_TYPO');

    const pcfc = resolveDh2ClusterCode('PCFC');
    expect(pcfc?.canonicalName).toBe('PACIFICA');
    expect(pcfc?.source).toBe('BROKER_SLANG_OR_TYPO');
  });

  it('extracts leads with official codes and broker typos accurately in partner chat', () => {
    const messages = [
      {
        sender: 'Agent Imran',
        text: 'Owner for rent in VRD 312 3BR: tariq@gmail.com 0501234567',
      },
      {
        sender: 'Agent Imran',
        text: 'Direct seller in PCFC 4 bed villa: seller@yahoo.com 0559998877',
      },
      {
        sender: 'Agent Imran',
        text: 'Villa in ALBZ unit 104: 0524443322',
      },
    ];

    const result = parseLeadsFromPartnerChat(messages, 'Agent Imran', '+971554206562');
    expect(result.extractedLeads.length).toBe(3);

    expect(result.extractedLeads[0].cluster).toBe('VARDON');
    expect(result.extractedLeads[0].unitOrVilla).toBe('VRD-312');

    expect(result.extractedLeads[1].cluster).toBe('PACIFICA');
    expect(result.extractedLeads[1].dealType).toBe('SALE');

    expect(result.extractedLeads[2].cluster).toBe('ALBIZIA');
    expect(result.extractedLeads[2].unitOrVilla).toBe('UNIT-104');
  });
});
