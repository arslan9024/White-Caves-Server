import { describe, it, expect } from 'vitest';
import { analyzeConversationAndPromoteHeat } from './ninaHeatAnalyzer.fp';

describe('ninaHeatAnalyzer.fp', () => {
  it('classifies ICE_COLD, COLD, WARM, and HOT with monotonic non-downgrade', () => {
    expect(
      analyzeConversationAndPromoteHeat({
        currentTier: 'ICE_COLD',
        outboundCount: 0,
        inboundCount: 0,
        latestInboundText: '',
      }).heatTier
    ).toBe('ICE_COLD');

    expect(
      analyzeConversationAndPromoteHeat({
        currentTier: 'ICE_COLD',
        outboundCount: 1,
        inboundCount: 1,
        latestInboundText: 'Yes hello, who is this?',
      }).heatTier
    ).toBe('COLD');

    expect(
      analyzeConversationAndPromoteHeat({
        currentTier: 'COLD',
        outboundCount: 2,
        inboundCount: 2,
        latestInboundText: 'I have a 3BR in DAMAC Hills 2, budget 130k AED',
      }).heatTier
    ).toBe('WARM');

    expect(
      analyzeConversationAndPromoteHeat({
        currentTier: 'WARM',
        outboundCount: 3,
        inboundCount: 3,
        latestInboundText: 'Let us confirm viewing, I can share my Title Deed and Emirates ID',
      }).heatTier
    ).toBe('HOT');

    // Monotonic guard: HOT never downgrades on short "ok"
    expect(
      analyzeConversationAndPromoteHeat({
        currentTier: 'HOT',
        outboundCount: 4,
        inboundCount: 4,
        latestInboundText: 'ok',
      }).heatTier
    ).toBe('HOT');
  });
});
