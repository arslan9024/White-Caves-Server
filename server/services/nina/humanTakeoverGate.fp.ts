export const HUMAN_TAKEOVER_WINDOW_MS = 30 * 60_000;

export function isHumanTakeoverActive(
  lastFromMeAtMs: number | null | undefined,
  nowMs: number = Date.now(),
): { blocked: boolean; remainingMs: number } {
  if (!lastFromMeAtMs || lastFromMeAtMs <= 0) return { blocked: false, remainingMs: 0 };
  const elapsed = nowMs - lastFromMeAtMs;
  if (elapsed < HUMAN_TAKEOVER_WINDOW_MS) {
    return { blocked: true, remainingMs: HUMAN_TAKEOVER_WINDOW_MS - elapsed };
  }
  return { blocked: false, remainingMs: 0 };
}
