/**
 * prosodyCalibrator.fp.ts
 * White Caves Real Estate LLC — AI Nina Prosody & Sentiment Calibrator (AEG-042)
 *
 * Analyzes vocal cues (hesitation, frustration, urgency) in call recordings
 * so Nina learns how top closers modulate pace and tone during negotiations.
 */

import { PROSODY_THRESHOLDS, type ProsodyState } from './voiceAndTone.constants.js';

export interface CallProsodyTelemetry {
  avgPauseMs: number;
  speechRateWpm: number;
  pitchVariance: number;
  interruptionCount: number;
}

export interface ProsodyCalibrationResult {
  detectedState: ProsodyState;
  recommendedCloserPace: 'SLOW_AND_REASSURING' | 'MATCH_URGENCY' | 'DEESCALATE_AND_LISTEN' | 'STEADY_CONSULTATIVE';
  coachingCue: string;
}

/**
 * Pure FP calibrator: maps vocal telemetry to prosody state and closer pace.
 */
export function calibrateProsody(telemetry: CallProsodyTelemetry): ProsodyCalibrationResult {
  if (
    telemetry.interruptionCount >= PROSODY_THRESHOLDS.FRUSTRATION_INTERRUPTIONS ||
    (telemetry.pitchVariance >= PROSODY_THRESHOLDS.HIGH_PITCH_VARIANCE &&
      telemetry.speechRateWpm >= PROSODY_THRESHOLDS.FAST_SPEECH_WPM)
  ) {
    return {
      detectedState: 'FRUSTRATION',
      recommendedCloserPace: 'DEESCALATE_AND_LISTEN',
      coachingCue: 'Lower vocal pace, acknowledge concern, and pause 1.5s before responding.',
    };
  }

  if (
    telemetry.avgPauseMs >= PROSODY_THRESHOLDS.HIGH_PAUSE_MS ||
    telemetry.speechRateWpm <= PROSODY_THRESHOLDS.SLOW_SPEECH_WPM
  ) {
    return {
      detectedState: 'HESITATION',
      recommendedCloserPace: 'SLOW_AND_REASSURING',
      coachingCue: 'Probe gently on cheque count, DLD fees, or handover timeline.',
    };
  }

  if (telemetry.speechRateWpm >= PROSODY_THRESHOLDS.FAST_SPEECH_WPM) {
    return {
      detectedState: 'URGENCY',
      recommendedCloserPace: 'MATCH_URGENCY',
      coachingCue: 'Deliver concise numbers and propose immediate viewing or Form F slot.',
    };
  }

  return {
    detectedState: 'CALM_ENGAGEMENT',
    recommendedCloserPace: 'STEADY_CONSULTATIVE',
    coachingCue: 'Maintain consultative cadence and anchor net yield / market comps.',
  };
}
