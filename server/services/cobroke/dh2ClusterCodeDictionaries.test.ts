import { describe, it, expect } from 'vitest';
import {
  resolveDh2ClusterCode,
  OFFICIAL_DAMAC_PMS_CODES,
  BROKER_WHATSAPP_SLANG_AND_TYPOS,
} from './dh2ClusterCodeDictionaries';
import { parseLeadsFromPartnerChat } from './ninaAgentIntelExtractor.fp';

describe('DH2 Cluster Code Dictionaries (Official DAMAC from Akoya PMS ProjectsInD2 vs Broker Slang/Typos)', () => {
  it('correctly identifies Official DAMAC PMS codes from Akoya PMS sheet ProjectsInD2 tab with 0.99 confidence', () => {
    // Official code VRD -> VARDON
    const vrd = resolveDh2ClusterCode('VRD');
    expect(vrd).not.toBeNull();
    expect(vrd?.canonicalName).toBe('VARDON');
    expect(vrd?.source).toBe('OFFICIAL_DAMAC_PMS');
    expect(vrd?.confidence).toBe(0.99);

    // Official code PCF -> PACIFICA (from ProjectsInD2 tab row 5)
    const pcf = resolveDh2ClusterCode('PCF');
    expect(pcf?.canonicalName).toBe('PACIFICA');
    expect(pcf?.source).toBe('OFFICIAL_DAMAC_PMS');
    expect(pcf?.officialCode).toBe('PCF');

    // Official code ABZ -> ALBIZIA (from ProjectsInD2 tab row 30)
    const abz = resolveDh2ClusterCode('ABZ');
    expect(abz?.canonicalName).toBe('ALBIZIA');
    expect(abz?.source).toBe('OFFICIAL_DAMAC_PMS');
    expect(abz?.officialCode).toBe('ABZ');

    // Official code AQA -> AQUILEGIA (from ProjectsInD2 tab row 12)
    const aqa = resolveDh2ClusterCode('AQA');
    expect(aqa?.canonicalName).toBe('AQUILEGIA');
    expect(aqa?.source).toBe('OFFICIAL_DAMAC_PMS');

    // Official code ATR -> ASTER (from ProjectsInD2 tab row 20)
    const atr = resolveDh2ClusterCode('ATR');
    expect(atr?.canonicalName).toBe('ASTER');
    expect(atr?.source).toBe('OFFICIAL_DAMAC_PMS');
  });

  it('correctly recognizes broker WhatsApp abbreviations and intentional/unintentional typos', () => {
    // Broker colloquial abbreviations like PAC, ALB (not in PMS ProjectsInD2)
    const pac = resolveDh2ClusterCode('PAC');
    expect(pac?.canonicalName).toBe('PACIFICA');
    expect(pac?.source).toBe('BROKER_SLANG_OR_TYPO');
    expect(pac?.confidence).toBe(0.92);
    expect(pac?.officialCode).toBe('PCF');

    const alb = resolveDh2ClusterCode('ALB');
    expect(alb?.canonicalName).toBe('ALBIZIA');
    expect(alb?.source).toBe('BROKER_SLANG_OR_TYPO');
    expect(alb?.officialCode).toBe('ABZ');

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
