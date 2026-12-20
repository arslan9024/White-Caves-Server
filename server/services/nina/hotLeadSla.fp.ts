export const HOT_LEAD_SLA_MINUTES = 15;

export function isHotLeadSlaBreached(
  tier: string,
  lastInboundAt: Date | string,
  lastAgentActionAt: Date | string | null | undefined,
  now: Date = new Date(Date.now()),
): boolean {
  if (tier !== 'HOT_NOW') return false;
  const inboundMs = new Date(lastInboundAt).getTime();
  const actionMs = lastAgentActionAt ? new Date(lastAgentActionAt).getTime() : 0;
  if (actionMs >= inboundMs) return false;
  return (now.getTime() - inboundMs) / 60_000 >= HOT_LEAD_SLA_MINUTES;
}
