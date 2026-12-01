/**
 * Pure FP DEWA / District Cooling & DAMAC Hills 2 Handover Checklist (Fix 54-55)
 * Zero I/O imports (AEG-046).
 */

export interface HandoverChecklistInput {
  community: string;
  dewaActivated: boolean;
  districtCoolingActivated: boolean;
  ejariRegistered: boolean;
  securityDepositCleared: boolean;
  dh2NocApproved?: boolean;
  dh2GatePassIssued?: boolean;
}

export interface HandoverCheckResult {
  readyForKeyHandover: boolean;
  missingItems: string[];
  isDamacHills2: boolean;
}

export function evaluateHandoverChecklist(input: HandoverChecklistInput): HandoverCheckResult {
  const missing: string[] = [];
  const isDamacHills2 = /damac\s*hills\s*2|dh2/i.test(input.community);

  if (!input.ejariRegistered) missing.push('EJARI_REGISTRATION');
  if (!input.dewaActivated) missing.push('DEWA_ACTIVATION');
  if (!input.districtCoolingActivated) missing.push('DISTRICT_COOLING_ACTIVATION');
  if (!input.securityDepositCleared) missing.push('SECURITY_DEPOSIT_CLEARED');

  if (isDamacHills2) {
    if (!input.dh2NocApproved) missing.push('DH2_NOC_APPROVAL');
    if (!input.dh2GatePassIssued) missing.push('DH2_GATE_PASS');
  }

  return {
    readyForKeyHandover: missing.length === 0,
    missingItems: missing,
    isDamacHills2,
  };
}
