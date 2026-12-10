import { describe, it, expect } from 'vitest';
import { calibrateProsody } from './prosodyCalibrator.fp.js';
import { analyzeCodeSwitch } from './codeSwitchNormalizer.fp.js';

describe('Nina Multi-Modal Voice & Tone Mastery', () => {
  it('detects HESITATION when avgPauseMs is high and recommends SLOW_AND_REASSURING', () => {
    const res = calibrateProsody({
      avgPauseMs: 1450,
      speechRateWpm: 110,
      pitchVariance: 0.18,
      interruptionCount: 0,
    });
    expect(res.detectedState).toBe('HESITATION');
    expect(res.recommendedCloserPace).toBe('SLOW_AND_REASSURING');
  });

  it('detects FRUSTRATION when interruptionCount >= 3', () => {
    const res = calibrateProsody({
      avgPauseMs: 400,
      speechRateWpm: 155,
      pitchVariance: 0.25,
      interruptionCount: 3,
    });
    expect(res.detectedState).toBe('FRUSTRATION');
    expect(res.recommendedCloserPace).toBe('DEESCALATE_AND_LISTEN');
  });

  it('detects BILINGUAL_CODE_SWITCH and canonicalizes Dubai real estate terms', () => {
    const res = analyzeCodeSwitch('أبغى تفاصيل الـ ejari وكم عدد الـ pdcs المطلوبة؟');
    expect(res.register).toBe('BILINGUAL_CODE_SWITCH');
    expect(res.detectedTerms).toContain('Ejari');
    expect(res.detectedTerms).toContain('PDCs');
    expect(res.normalizedText).toContain('Ejari');
    expect(res.normalizedText).toContain('PDCs');
  });
});
