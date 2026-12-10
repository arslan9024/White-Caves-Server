/**
 * voiceAndTone.constants.ts
 * White Caves Real Estate LLC — AI Nina Multi-Modal Voice & Tone Constants (AEG-057)
 */

export type ProsodyState = 'HESITATION' | 'FRUSTRATION' | 'URGENCY' | 'CALM_ENGAGEMENT';

export const PROSODY_THRESHOLDS = {
  HIGH_PAUSE_MS: 1200,
  FAST_SPEECH_WPM: 165,
  SLOW_SPEECH_WPM: 95,
  HIGH_PITCH_VARIANCE: 0.35,
  FRUSTRATION_INTERRUPTIONS: 3,
} as const;

export const DUBAI_REAL_ESTATE_GLOSSARY: Record<string, string> = {
  ejari: 'Ejari',
  'form a': 'Form A',
  'form b': 'Form B',
  'form f': 'Form F',
  noc: 'NOC',
  pdc: 'PDCs',
  pdcs: 'PDCs',
  oqood: 'Oqood',
  dewa: 'DEWA',
  dld: 'DLD',
  rera: 'RERA',
  mou: 'MOU',
};
