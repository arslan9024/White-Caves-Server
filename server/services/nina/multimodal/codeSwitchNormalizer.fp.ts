/**
 * codeSwitchNormalizer.fp.ts
 * White Caves Real Estate LLC — AI Nina EN/AR Code-Switching Normalizer (AEG-042)
 *
 * Handles natural Dubai business communication across English, Arabic,
 * and regional real estate terminology (Ejari, Form A/B/F, NOC, PDCs).
 */

import { DUBAI_REAL_ESTATE_GLOSSARY } from './voiceAndTone.constants.js';

export type CodeSwitchRegister = 'EN_PRIMARY' | 'AR_PRIMARY' | 'BILINGUAL_CODE_SWITCH';

export interface CodeSwitchAnalysis {
  register: CodeSwitchRegister;
  normalizedText: string;
  detectedTerms: string[];
  recommendedReplyLanguage: 'EN' | 'AR';
}

const ARABIC_CHAR_REGEX = /[\u0600-\u06FF]/;
const LATIN_CHAR_REGEX = /[A-Za-z]/;

/**
 * Pure FP normalizer: detects EN/AR code-switching and canonicalizes
 * Dubai real estate terminology.
 */
export function analyzeCodeSwitch(text: string): CodeSwitchAnalysis {
  let normalizedText = text.trim();
  const detectedTerms: string[] = [];

  for (const [raw, canonical] of Object.entries(DUBAI_REAL_ESTATE_GLOSSARY)) {
    const pattern = new RegExp(`\\b${raw.replace(/\s+/g, '\\s+')}\\b`, 'gi');
    if (pattern.test(normalizedText)) {
      detectedTerms.push(canonical);
      normalizedText = normalizedText.replace(pattern, canonical);
    }
  }

  const hasArabic = ARABIC_CHAR_REGEX.test(normalizedText);
  const hasLatin = LATIN_CHAR_REGEX.test(normalizedText);

  let register: CodeSwitchRegister = 'EN_PRIMARY';
  if (hasArabic && hasLatin) {
    register = 'BILINGUAL_CODE_SWITCH';
  } else if (hasArabic) {
    register = 'AR_PRIMARY';
  }

  return {
    register,
    normalizedText,
    detectedTerms: Array.from(new Set(detectedTerms)),
    recommendedReplyLanguage: register === 'AR_PRIMARY' ? 'AR' : 'EN',
  };
}
