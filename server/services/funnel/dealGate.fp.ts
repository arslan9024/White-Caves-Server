/**
 * dealGate.fp.ts
 * Pure FP statutory deal-closure gate (DLD/Ejari, FTA 5% VAT, PDC clearance).
 * Standard: AEGIS V6.0 (AEG-042 < 350 lines).
 */

export interface DealClosureGateInput {
  hasSignedContract: boolean;
  hasPdcCleared: boolean;
  hasVat5PctAccounted: boolean;
  dldOrEjariId: string | null;
}

export interface DealClosureGateResult {
  allowed: boolean;
  missingRequirements: string[];
}

export function evaluateDealClosureGate(input: DealClosureGateInput): DealClosureGateResult {
  const missing: string[] = [];
  if (!input.hasSignedContract) missing.push('SIGNED_CONTRACT_OR_FORM_A_B_I');
  if (!input.hasPdcCleared) missing.push('PDC_LEDGER_CLEARANCE');
  if (!input.hasVat5PctAccounted) missing.push('FTA_5_PCT_VAT_RESERVE');
  if (!input.dldOrEjariId || input.dldOrEjariId.trim().length === 0) {
    missing.push('DLD_OR_EJARI_REFERENCE');
  }

  return {
    allowed: missing.length === 0,
    missingRequirements: missing,
  };
}
