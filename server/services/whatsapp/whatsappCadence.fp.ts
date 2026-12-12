/**
 * Pure FP human-cadence typing indicator & inter-message jitter engine (Point 8).
 */

export interface CadenceConfig {
  minTypingMs: number;
  maxTypingMs: number;
  msPerChar: number;
  minDelayMs: number;
  maxDelayMs: number;
}

export const DEFAULT_CADENCE_CONFIG: CadenceConfig = {
  minTypingMs: 1200,
  maxTypingMs: 6500,
  msPerChar: 45,
  minDelayMs: 15_000,
  maxDelayMs: 45_000,
};

/**
 * Computes realistic typing indicator duration (ms) for a message length,
 * clamped between `minTypingMs` and `maxTypingMs` with optional jitter ratio [0, 1).
 */
export function computeTypingDurationMs(
  messageLength: number,
  jitterRatio = 0.5,
  config: CadenceConfig = DEFAULT_CADENCE_CONFIG
): number {
  const safeLen = Math.max(0, Math.floor(messageLength));
  const clampedJitter = Math.min(1, Math.max(0, jitterRatio));
  const baseMs = safeLen * config.msPerChar;
  const jitterFactor = 0.85 + clampedJitter * 0.3; // 0.85x to 1.15x
  const raw = Math.round(baseMs * jitterFactor);
  return Math.min(config.maxTypingMs, Math.max(config.minTypingMs, raw));
}

/**
 * Computes randomized inter-message delay (ms) between `minDelayMs` and `maxDelayMs`.
 */
export function computeInterMessageDelayMs(
  randomUnit = 0.5,
  config: CadenceConfig = DEFAULT_CADENCE_CONFIG
): number {
  const clamped = Math.min(1, Math.max(0, randomUnit));
  const span = Math.max(0, config.maxDelayMs - config.minDelayMs);
  return Math.round(config.minDelayMs + span * clamped);
}
