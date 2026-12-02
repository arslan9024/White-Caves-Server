import { describe, it, expect } from 'vitest';
import { detectCobrokeInbound } from './cobrokeDetector.fp.js';

describe('cobrokeDetector.fp — Co-Broke & Agent Detection', () => {
  it('routes agent/broker messages to NinaPartnerIntelService', () => {
    expect(detectCobrokeInbound('Hi, I am a RERA broker, open to co-broke?')).toEqual({
      isCobroke: true,
      routeTo: 'NinaPartnerIntelService',
    });
    expect(detectCobrokeInbound('I am the owner of this villa')).toEqual({
      isCobroke: false,
      routeTo: 'StandardLeadPipeline',
    });
  });
});
