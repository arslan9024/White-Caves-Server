/**
 * signatureAudit.service.ts — OOP service (AEG-046)
 *
 * Digital Signature & OTP Verification Audit.
 * Records OTP verification hash, signer IP, timestamp, and document
 * SHA-256 checksum whenever Form A, renewal notices, or offers are
 * digitally confirmed. Immutable audit trail per AEG-043-P.
 */

import crypto from 'node:crypto';

export type DocumentKind =
  | 'FORM_A'
  | 'FORM_B'
  | 'FORM_I'
  | 'TENANCY_CONTRACT'
  | 'RENEWAL_NOTICE'
  | 'OFFER';

export type SignatureAuditInput = {
  documentId: string;
  documentKind: DocumentKind;
  signerUserId: string;
  signerEmail: string;
  signerIp: string;
  otpCode: string;
  documentContent: string; // raw content to be checksummed
};

export type SignatureAuditEntry = {
  auditId: string;
  documentId: string;
  documentKind: DocumentKind;
  signerUserId: string;
  signerEmail: string;
  signerIp: string;
  otpHash: string;
  documentChecksum: string;
  verifiedAt: string;
};

export class SignatureAuditService {
  private readonly log: SignatureAuditEntry[] = [];

  /**
   * Record a successful OTP verification for a signed document.
   * Returns the immutable audit entry.
   */
  recordSignature(input: SignatureAuditInput): SignatureAuditEntry {
    const auditId = crypto.randomUUID();

    const otpHash = crypto
      .createHash('sha256')
      .update(input.otpCode)
      .digest('hex');

    const documentChecksum = crypto
      .createHash('sha256')
      .update(input.documentContent)
      .digest('hex');

    const entry: SignatureAuditEntry = Object.freeze({
      auditId,
      documentId: input.documentId,
      documentKind: input.documentKind,
      signerUserId: input.signerUserId,
      signerEmail: input.signerEmail,
      signerIp: input.signerIp,
      otpHash,
      documentChecksum,
      verifiedAt: new Date().toISOString(),
    });

    this.log.push(entry);
    return entry;
  }

  /** Retrieve audit entry by auditId */
  getEntry(auditId: string): SignatureAuditEntry | undefined {
    return this.log.find((e: any) => e.auditId === auditId);
  }

  /** All audit entries for a document */
  getDocumentHistory(documentId: string): SignatureAuditEntry[] {
    return this.log.filter((e: any) => e.documentId === documentId);
  }

  /** Verify document integrity against stored checksum */
  verifyDocumentIntegrity(documentId: string, content: string): boolean {
    const checksum = crypto
      .createHash('sha256')
      .update(content)
      .digest('hex');
    return this.log.some(
      (e: any) => e.documentId === documentId && e.documentChecksum === checksum,
    );
  }
}

export const signatureAuditService = new SignatureAuditService();
