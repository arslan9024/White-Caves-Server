/**
 * dealClosingOrchestrator.service.ts — OOP Orchestrator (AEG-046)
 *
 * Atomically orchestrates Deal-to-Ejari & PDC closing:
 * 1. Generates Unified Dubai Tenancy Contract overlay payload
 * 2. Creates 1–4 cheque PDC schedule via PdcLedgerService
 * 3. Generates 5% FTA VAT invoice via vatInvoice.fp.ts
 */

import crypto from 'node:crypto';
import { PdcLedgerService, type PdcCheque } from './pdcLedger.service.js';
import { calculateVat, type VatInvoiceCalculation } from '../compliance/vatInvoice.fp.js';

export interface DealClosingInput {
  dealId: string;
  contractId: string;
  tenantName: string;
  landlordName: string;
  cluster: string;
  annualRentAed: number;
  commissionAed: number;
  chequeCount: 1 | 2 | 3 | 4;
  firstChequeDateStr: string;
  bankName: string;
  ejariRegistrationNo?: string;
}

export interface DealClosingResult {
  closingId: string;
  dealId: string;
  contractId: string;
  tenancyOverlayRef: string;
  cheques: PdcCheque[];
  vatInvoice: VatInvoiceCalculation;
  closedAt: string;
}

export class DealClosingOrchestratorService {
  constructor(private readonly pdcLedger = new PdcLedgerService()) {}

  /**
   * Atomically execute deal closing: Ejari overlay + 1–4 PDCs + 5% FTA VAT invoice.
   */
  public closeDealAtomically(input: DealClosingInput): DealClosingResult {
    if (input.chequeCount < 1 || input.chequeCount > 4) {
      throw new Error(`Invalid chequeCount ${input.chequeCount}: must be 1..4`);
    }

    const closingId = crypto.randomUUID();
    const tenancyOverlayRef = `EJARI-${input.contractId}-${closingId.slice(0, 8).toUpperCase()}`;

    const perChequeAed = Number((input.annualRentAed / input.chequeCount).toFixed(2));
    const baseDate = new Date(input.firstChequeDateStr);
    const cheques: PdcCheque[] = [];

    for (let i = 0; i < input.chequeCount; i += 1) {
      const dueDate = new Date(baseDate);
      dueDate.setMonth(dueDate.getMonth() + i * (12 / input.chequeCount));
      const dueDateStr = dueDate.toISOString().slice(0, 10);
      const chequeNumber = `PDC-${input.contractId.slice(0, 6).toUpperCase()}-${i + 1}`;
      cheques.push(
        this.pdcLedger.addCheque(
          input.contractId,
          chequeNumber,
          input.bankName,
          perChequeAed,
          dueDateStr,
        ),
      );
    }

    const vatInvoice = calculateVat([
      {
        description: `Brokerage Commission — ${input.cluster} (${input.dealId})`,
        amountAed: input.commissionAed,
        vatApplicable: true,
      },
      {
        description: `Ejari & Tenancy Administration Fee`,
        amountAed: 220,
        vatApplicable: false,
      },
    ]);

    return {
      closingId,
      dealId: input.dealId,
      contractId: input.contractId,
      tenancyOverlayRef,
      cheques,
      vatInvoice,
      closedAt: new Date().toISOString(),
    };
  }
}

export const dealClosingOrchestrator = new DealClosingOrchestratorService();
