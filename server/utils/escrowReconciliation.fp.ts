export function reconcileEscrowBalances(
  ledgerEntries: Array<{ type: 'DEPOSIT' | 'DISBURSEMENT'; amountAed: number }>,
  bankStatementBalanceAed: number,
): { ledgerBalanceAed: number; bankBalanceAed: number; varianceAed: number; reconciled: boolean } {
  const ledgerBalanceAed = Number(
    ledgerEntries
      .reduce((acc: any, e: any) => acc + (e.type === 'DEPOSIT' ? e.amountAed : -e.amountAed), 0)
      .toFixed(2),
  );
  const bankBalanceAed = Number(bankStatementBalanceAed.toFixed(2));
  const varianceAed = Number((bankBalanceAed - ledgerBalanceAed).toFixed(2));
  return {
    ledgerBalanceAed,
    bankBalanceAed,
    varianceAed,
    reconciled: Math.abs(varianceAed) < 0.01,
  };
}
