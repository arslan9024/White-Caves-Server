/**
 * Pure FP Commission Split Calculator (Co-Broker Form I & Internal Splits) (Fix 58)
 * Zero I/O imports (AEG-046).
 */

export interface CommissionSplitInput {
  grossCommissionAed: number;
  coBrokerFormISharePercent?: number; // e.g. 50 for 50/50 Form I co-brokerage
  internalAgentSharePercent: number; // e.g. 60 or 70
}

export interface CommissionSplitResult {
  grossCommissionAed: number;
  vatAed: number;
  coBrokerPayoutAed: number;
  whiteCavesNetCommissionAed: number;
  agentPayoutAed: number;
  houseRetentionAed: number;
}

export function computeCommissionSplit(input: CommissionSplitInput): CommissionSplitResult {
  const gross = Math.max(0, input.grossCommissionAed);
  const vatAed = Number((gross * 0.05).toFixed(2));
  const coBrokerPct = Math.min(100, Math.max(0, input.coBrokerFormISharePercent ?? 0));
  const coBrokerPayoutAed = Number(((gross * coBrokerPct) / 100).toFixed(2));
  const whiteCavesNetCommissionAed = Number((gross - coBrokerPayoutAed).toFixed(2));
  const agentPct = Math.min(100, Math.max(0, input.internalAgentSharePercent));
  const agentPayoutAed = Number(((whiteCavesNetCommissionAed * agentPct) / 100).toFixed(2));
  const houseRetentionAed = Number((whiteCavesNetCommissionAed - agentPayoutAed).toFixed(2));

  return {
    grossCommissionAed: gross,
    vatAed,
    coBrokerPayoutAed,
    whiteCavesNetCommissionAed,
    agentPayoutAed,
    houseRetentionAed,
  };
}
