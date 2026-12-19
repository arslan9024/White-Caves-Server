/**
 * @file server/services/sales/secondarySalesFinance.fp.ts
 * @description Pure FP Stage 7 5% UAE FTA VAT & brokerage commission calculator and clearance evaluator.
 * @compliance AEG-042 (< 350 lines, zero hardcoded values), AEG-046 (Pure FP)
 */

import {
  DEFAULT_COMMISSION_RATE_PCT,
  UAE_VAT_RATE_PCT,
} from '../../../shared/contracts/secondarySales.constants';
import type { Stage7FinanceSummary } from '../../../shared/contracts/secondarySales.types';
import { calculateFtaVat } from '../../../shared/domain/dubaiRealEstate.fp';
import { generateInvoiceNumber } from '../compliance/vatInvoice.fp';

export interface SecondarySaleFinanceAmounts {
  readonly salePriceAed: number;
  readonly commissionRatePct: number;
  readonly grossCommissionAed: number;
  readonly vatRatePct: number;
  readonly vatAmountAed: number;
  readonly totalCommissionWithVatAed: number;
}

export interface Stage7ClearanceInput {
  readonly salePriceAed: number;
  readonly commissionRatePct?: number;
  readonly vatInvoiceNumber?: string | null;
  readonly vatCleared?: boolean;
  readonly commissionCleared?: boolean;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function calculateSecondarySaleCommissionAndVat(
  salePriceAed: number,
  commissionRatePct: number = DEFAULT_COMMISSION_RATE_PCT,
): SecondarySaleFinanceAmounts {
  const safePrice = Number.isFinite(salePriceAed) && salePriceAed > 0 ? round2(salePriceAed) : 0;
  const safeRate =
    Number.isFinite(commissionRatePct) && commissionRatePct >= 0
      ? commissionRatePct
      : DEFAULT_COMMISSION_RATE_PCT;
  const grossCommissionAed = round2(safePrice * (safeRate / 100));
  const vatBreakdown = calculateFtaVat(grossCommissionAed);

  return {
    salePriceAed: safePrice,
    commissionRatePct: safeRate,
    grossCommissionAed: vatBreakdown.subtotalAed,
    vatRatePct: UAE_VAT_RATE_PCT,
    vatAmountAed: vatBreakdown.vatAed,
    totalCommissionWithVatAed: vatBreakdown.totalAed,
  };
}

export function evaluateStage7Clearance(input: Stage7ClearanceInput): Stage7FinanceSummary {
  const amounts = calculateSecondarySaleCommissionAndVat(
    input.salePriceAed,
    input.commissionRatePct,
  );
  const vatInvoiceNumber =
    typeof input.vatInvoiceNumber === 'string' && input.vatInvoiceNumber.trim().length > 0
      ? input.vatInvoiceNumber.trim()
      : null;
  const vatCleared = Boolean(input.vatCleared);
  const commissionCleared = Boolean(input.commissionCleared);

  const blockingErrors: string[] = [];
  if (!vatInvoiceNumber) {
    blockingErrors.push('MISSING_VAT_INVOICE_NUMBER');
  }
  if (!vatCleared) {
    blockingErrors.push('VAT_NOT_CLEARED');
  }
  if (!commissionCleared) {
    blockingErrors.push('COMMISSION_NOT_CLEARED');
  }

  return {
    ...amounts,
    vatInvoiceNumber,
    vatCleared,
    commissionCleared,
    canClearStage7: blockingErrors.length === 0,
    blockingErrors,
  };
}

export function buildSecondarySaleVatInvoiceNumber(sequence: number): string {
  const safeSeq = Number.isFinite(sequence) && sequence > 0 ? Math.floor(sequence) : 1;
  return generateInvoiceNumber(safeSeq);
}
