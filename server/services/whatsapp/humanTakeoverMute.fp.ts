// server/services/whatsapp/humanTakeoverMute.fp.ts
// Pure FP 30-minute human takeover mute guard for inbox3 & phone from_me replies.

export const DEFAULT_HUMAN_TAKEOVER_MUTE_MS = 30 * 60 * 1000;

export interface HumanTakeoverMuteState {
  muted: boolean;
  remainingMs: number;
}

/**
 * Returns true if a human broker replied within `muteMs` (default 30 minutes).
 */
export function checkHumanTakeoverMute(
  lastHumanReplyAtMs: number | null | undefined,
  nowMs: number = Date.now(),
  muteMs: number = DEFAULT_HUMAN_TAKEOVER_MUTE_MS
): HumanTakeoverMuteState {
  if (!lastHumanReplyAtMs || !Number.isFinite(lastHumanReplyAtMs)) {
    return { muted: false, remainingMs: 0 };
  }
  const elapsed = nowMs - lastHumanReplyAtMs;
  if (elapsed < 0 || elapsed >= muteMs) {
    return { muted: false, remainingMs: 0 };
  }
  return { muted: true, remainingMs: muteMs - elapsed };
}
