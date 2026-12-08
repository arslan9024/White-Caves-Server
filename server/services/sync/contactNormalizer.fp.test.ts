import { describe, it, expect } from 'vitest';
import {
  normalizeGooglePerson,
  maskSensitiveNoteFields,
  detectDh2Cluster,
} from './contactNormalizer.fp.js';
import { resolveAgentRouting } from './agentRouter.fp.js';

describe('contactNormalizer.fp', () => {
  it('normalizes UAE phone to E.164 and detects DH2 cluster + past client', () => {
    const result = normalizeGooglePerson({
      resourceName: 'people/c12345',
      names: [{ displayName: 'Ahmed Al Mansoor' }],
      phoneNumbers: [{ value: '050 123 4567' }],
      biographies: [{ value: '2023 Primrose tenant, closed Ejari, unit 42' }],
      metadata: { sources: [{ updateTime: '2023-05-10T00:00:00Z' }] },
    });

    expect(result).not.toBeNull();
    expect(result?.phoneE164).toBe('+971501234567');
    expect(result?.community).toBe('DAMAC_HILLS_2');
    expect(result?.cluster).toBe('PRIMROSE');
    expect(result?.roles).toContain('TENANT');
    expect(result?.isPastClient).toBe(true);
    expect(result?.campaignTrack).toBe('DH2_TENANCY_RENEWAL');
    expect(result?.notes).toContain('[REDACTED_UNIT_ID]');
  });

  it('masks sensitive unit/DEWA/plot numbers per AEG-043-P', () => {
    const masked = maskSensitiveNoteFields(
      'Villa 12, Plot 445, DEWA Premise No: 998877'
    );
    expect(masked).not.toContain('998877');
    expect(masked).toContain('[REDACTED_UNIT_ID]');
  });

  it('detects DH2 cluster case-insensitively', () => {
    expect(detectDh2Cluster('Vardon cluster townhouse')).toEqual({
      community: 'DAMAC_HILLS_2',
      cluster: 'VARDON',
    });
  });
});

describe('agentRouter.fp', () => {
  it('routes TENANT to DAISY + LINDA and locks ownership', () => {
    const decision = resolveAgentRouting(['TENANT']);
    expect(decision.primaryAgent).toBe('DAISY');
    expect(decision.secondaryAgents).toContain('LINDA');
    expect(decision.lockStatus).toBe('LOCKED');
  });

  it('respects existing LOCKED agent to prevent cross-agent collision', () => {
    const decision = resolveAgentRouting(['TENANT'], 'NINA', 'LOCKED');
    expect(decision.primaryAgent).toBe('NINA');
    expect(decision.lockStatus).toBe('LOCKED');
  });
});
