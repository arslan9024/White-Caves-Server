// server/domains/lead/leadClawback.fp.ts (< 350 lines | GAP-04 120-min SLA)
export const LEAD_SLA_MINUTES = 120;

export function shouldClawbackToDiana(
  assignedAtIso: string,
  lastAgentTouchIso: string | null,
  nowIso: string
): boolean {
  if (lastAgentTouchIso) return false;
  const assignedMs = Date.parse(assignedAtIso);
  const nowMs = Date.parse(nowIso);
  if (Number.isNaN(assignedMs) || Number.isNaN(nowMs)) {
    throw new Error('LEAD_SLA_ERR:INVALID_TIMESTAMP');
  }
  const elapsedMinutes = (nowMs - assignedMs) / 60_000;
  return elapsedMinutes >= LEAD_SLA_MINUTES;
}
