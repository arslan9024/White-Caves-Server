export function formatSimCooldownStatus(
  phone: string,
  cooldownUntilMs: number,
  hourlySent: number,
  nowMs: number = Date.now(),
): string {
  const remainingSec = Math.max(0, Math.ceil((cooldownUntilMs - nowMs) / 1000));
  return remainingSec > 0
    ? `${phone}: COOLDOWN (${remainingSec}s remaining) | hourlySent=${hourlySent}`
    : `${phone}: READY | hourlySent=${hourlySent}`;
}
