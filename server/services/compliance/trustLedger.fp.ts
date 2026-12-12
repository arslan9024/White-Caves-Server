/**
 * Pure FP Escrow & Client Trust Ledger Reconciliation (Point 47).
 * Separates company operating revenue from client security deposits and rental cheques.
 */

export interface TrustLedgerEntry {
  accountType: 'OPERATING' | 'CLIENT_TRUST';
  amountAed: number;
  direction: 'CREDIT' | 'DEBIT';
}

export interface TrustReconciliationResult {
  operatingBalanceAed: number;
  clientTrustBalanceAed: number;
  zeroVariance: boolean;
}

export function reconcileTrustLedger(
  entries: readonly TrustLedgerEntry[],
  expectedTrustBalanceAed: number
): TrustReconciliationResult {
  let operatingBalanceAed = 0;
  let clientTrustBalanceAed = 0;

  for (const entry of entries) {
    const signed = entry.direction === 'CREDIT' ? entry.amountAed : -entry.amountAed;
    if (entry.accountType === 'OPERATING') operatingBalanceAed += signed;
    else clientTrustBalanceAed += signed;
  }

  return {
    operatingBalanceAed,
    clientTrustBalanceAed,
    zeroVariance: clientTrustBalanceAed === expectedTrustBalanceAed,
  };
}
