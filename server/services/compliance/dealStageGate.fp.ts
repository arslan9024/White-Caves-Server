/**
 * Pure FP Deal Pipeline Stage Gate Enforcer (Point 51).
 * Blocks CLOSED_WON unless commission invoice, KYC, and signed contract are verified.
 */

export interface DealCloseGateInput {
  hasCommissionInvoice: boolean;
  kycVerified: boolean;
  hasSignedContract: boolean;
}

export interface DealCloseGateResult {
  allowed: boolean;
  missingRequirements: string[];
}

export function evaluateDealCloseGate(input: DealCloseGateInput): DealCloseGateResult {
  const missingRequirements: string[] = [];
  if (!input.hasCommissionInvoice) missingRequirements.push('COMMISSION_INVOICE');
  if (!input.kycVerified) missingRequirements.push('KYC_VERIFIED');
  if (!input.hasSignedContract) missingRequirements.push('SIGNED_CONTRACT');

  return {
    allowed: missingRequirements.length === 0,
    missingRequirements,
  };
}
