const MIN_NURTURE_HOURS = 72;
const MAX_NURTURE_HOURS = 7 * 24;

export function isEligibleForPart6Nurture(
  lastTouchAt: Date | string,
  optedOut: boolean,
  now: Date = new Date(Date.now()),
): { eligible: boolean; reason?: string } {
  if (optedOut) return { eligible: false, reason: 'OPTED_OUT' };
  const hours = (now.getTime() - new Date(lastTouchAt).getTime()) / 3_600_000;
  if (hours < MIN_NURTURE_HOURS) return { eligible: false, reason: 'TOO_SOON_UNDER_72H' };
  if (hours > MAX_NURTURE_HOURS) return { eligible: false, reason: 'EXPIRED_OVER_7D' };
  return { eligible: true };
}
