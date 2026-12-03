/**
 * amlCompliance.service.ts — OOP service (AEG-046)
 *
 * DNFBP AML/KYC Compliance Logger.
 * Enforces KYC checklists prior to closing secondary sales or high-value
 * leases. Produces immutable audit log entries in the database.
 *
 * AEG-043-P: Never exposes raw private fields in log payloads.
 */

import crypto from 'node:crypto';

export type KycStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'ESCALATED';
export type TransactionType = 'SECONDARY_SALE' | 'HIGH_VALUE_LEASE' | 'RENEWAL';

export type KycChecklistInput = {
  leadId: string;
  transactionType: TransactionType;
  emiratesIdHash: string;
  passportHash?: string;
  uboDeclarationProvided: boolean;
  sourceOfFundsFlagged: boolean;
  riskScore?: number;
  reviewedBy: string;
};

export type AmlAuditEntry = {
  auditId: string;
  leadId: string;
  transactionType: TransactionType;
  status: KycStatus;
  checklistHash: string;
  timestamp: string;
  reviewedBy: string;
  sourceOfFundsFlagged: boolean;
  escalationReason?: string;
};

export type KycGateResult = {
  passed: boolean;
  status: KycStatus;
  auditId: string;
  escalationReason?: string;
};

/** Minimum annual rent (AED) that triggers mandatory KYC */
const HIGH_VALUE_LEASE_THRESHOLD_AED = 300_000;
const HIGH_RISK_SCORE_THRESHOLD = 70;

export class AmlComplianceService {
  private auditLog: AmlAuditEntry[] = [];

  /**
   * Run KYC gate checks and record an immutable audit entry.
   * Returns KycGateResult indicating if the transaction may proceed.
   */
  runKycGate(
    input: KycChecklistInput,
    annualRentOrSalePrice?: number,
  ): KycGateResult {
    const auditId = crypto.randomUUID();
    const timestamp = new Date().toISOString();

    const isHighValueLease =
      input.transactionType === 'HIGH_VALUE_LEASE' &&
      (annualRentOrSalePrice ?? 0) >= HIGH_VALUE_LEASE_THRESHOLD_AED;

    let status: KycStatus = 'APPROVED';
    let escalationReason: string | undefined;

    // Mandatory UBO declaration for sales and high-value leases
    if (
      !input.uboDeclarationProvided &&
      (input.transactionType === 'SECONDARY_SALE' || isHighValueLease)
    ) {
      status = 'REJECTED';
      escalationReason = 'UBO declaration not provided';
    }

    // Source of funds flag auto-escalates
    if (input.sourceOfFundsFlagged) {
      status = 'ESCALATED';
      escalationReason = escalationReason
        ? `${escalationReason}; Source of funds flagged`
        : 'Source of funds flagged';
    }

    // High risk score escalates
    if ((input.riskScore ?? 0) >= HIGH_RISK_SCORE_THRESHOLD) {
      status = 'ESCALATED';
      escalationReason = escalationReason
        ? `${escalationReason}; Risk score ${input.riskScore}`
        : `Risk score ${input.riskScore} exceeds threshold`;
    }

    const checklistPayload = JSON.stringify({
      leadId: input.leadId,
      transactionType: input.transactionType,
      emiratesIdHash: input.emiratesIdHash,
      passportHash: input.passportHash,
      uboDeclarationProvided: input.uboDeclarationProvided,
      sourceOfFundsFlagged: input.sourceOfFundsFlagged,
      riskScore: input.riskScore,
    });

    const checklistHash = crypto
      .createHash('sha256')
      .update(checklistPayload)
      .digest('hex');

    const entry: AmlAuditEntry = {
      auditId,
      leadId: input.leadId,
      transactionType: input.transactionType,
      status,
      checklistHash,
      timestamp,
      reviewedBy: input.reviewedBy,
      sourceOfFundsFlagged: input.sourceOfFundsFlagged,
      escalationReason,
    };

    // Immutable append — no mutations or deletions allowed
    this.auditLog.push(Object.freeze(entry));

    return {
      passed: status === 'APPROVED',
      status,
      auditId,
      escalationReason,
    };
  }

  /** Retrieve audit entry by ID (read-only) */
  getAuditEntry(auditId: string): AmlAuditEntry | undefined {
    return this.auditLog.find((e: any) => e.auditId === auditId);
  }

  /** List all audit entries for a lead (read-only) */
  getLeadAuditHistory(leadId: string): AmlAuditEntry[] {
    return this.auditLog.filter((e: any) => e.leadId === leadId);
  }

  /** Count pending escalations */
  getPendingEscalationCount(): number {
    return this.auditLog.filter((e: any) => e.status === 'ESCALATED').length;
  }
}

export const amlComplianceService = new AmlComplianceService();
