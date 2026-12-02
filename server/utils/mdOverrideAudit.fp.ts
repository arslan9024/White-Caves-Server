export interface MdOverrideAuditEntry {
  actorId: string;
  dealId: string;
  previousSplitPct: number;
  newSplitPct: number;
  reason: string;
  timestamp: string;
}

export function buildMdOverrideAudit(
  actorId: string,
  dealId: string,
  previousSplitPct: number,
  newSplitPct: number,
  reason: string,
): MdOverrideAuditEntry {
  return {
    actorId,
    dealId,
    previousSplitPct,
    newSplitPct,
    reason: reason.trim() || 'MD_OVERRIDE',
    timestamp: new Date().toISOString(),
  };
}
