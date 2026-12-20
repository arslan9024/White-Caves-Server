import crypto from 'crypto';
import ContractSignature from '../../models/ContractSignature.js';
import SignatureToken from '../../models/SignatureToken.js';
import SignatureAudit from '../../models/SignatureAudit.js';
import Contract from '../../models/Contract.js';

interface SignatureServiceContext {
  createAuditLog(
    contractId: unknown,
    actor: string,
    action: string,
    details: Record<string, unknown>
  ): Promise<unknown>;
  createSignatureRequest(data: Record<string, unknown>): Promise<unknown>;
}

export const signatureHelpers = {
  async resendSigningRequest(signatureId: any) {
    try {
      const signature: any = await ContractSignature.findById(signatureId);
      if (!signature) {
        throw new Error('Signature not found');
      }

      // Generate new token
      const newToken = crypto.randomBytes(32).toString('hex');
      const newExpiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

      signature.token = newToken;
      signature.expiresAt = newExpiresAt;
      signature.pageViews = [];
      await signature.save();

      // Create audit log
      await (this as unknown as SignatureServiceContext).createAuditLog(signature.contractId, 'system', 'request_resent', {
        signatureId,
        expiresAt: newExpiresAt,
      });

      return {
        signatureId: signature._id,
        token: newToken,
        signingLink: `/contracts/sign/${signature.contractId}/${newToken}`,
        expiresAt: newExpiresAt,
      };
    } catch (error: any) {
      throw new Error(`Failed to resend signing request: ${error.message}`);
    }
  },

  /**
   * Cancel signature request
   * @param {String} signatureId - Signature ID
   * @returns {Promise<Object>} Cancelled signature
   */
  async cancelSignatureRequest(signatureId: any) {
    try {
      const signature: any = await ContractSignature.findByIdAndUpdate(
        signatureId,
        { status: 'cancelled', cancelledAt: new Date() },
        { new: true }
      );

      if (!signature) {
        throw new Error('Signature not found');
      }

      // Create audit log
      await (this as unknown as SignatureServiceContext).createAuditLog(signature.contractId, 'system', 'request_cancelled', {
        signatureId,
      });

      return signature;
    } catch (error: any) {
      throw new Error(`Failed to cancel signature request: ${error.message}`);
    }
  },

  /**
   * Get signature statistics for a contract
   * @param {String} contractId - Contract ID
   * @returns {Promise<Object>} Signature statistics
   */
  async getSignatureStats(contractId: any) {
    try {
      const signatures = await ContractSignature.find({ contractId });
      const auditLogs = await SignatureAudit.find({ contractId }).sort({
        timestamp: -1,
      });

      const stats: Record<string, any> = {
        contractId,
        totalSignatures: signatures.length,
        signed: signatures.filter((s: any) => s.status === 'signed').length,
        pending: signatures.filter((s: any) => s.status === 'pending').length,
        expired: signatures.filter((s: any) => s.status === 'expired').length,
        cancelled: signatures.filter((s: any) => s.status === 'cancelled').length,
        averageSigningTime: this.calculateAverageSigningTime(signatures),
        lastActivity: (auditLogs[0] as unknown as { timestamp?: Date } | undefined)?.timestamp || null,
        auditLogCount: auditLogs.length,
      };

      return stats;
    } catch (error: any) {
      throw new Error(`Failed to get signature stats: ${error.message}`);
    }
  },

  /**
   * Calculate average time to sign
   * @param {Array} signatures - Signature records
   * @returns {String} Human-readable average signing time
   */
  calculateAverageSigningTime(signatures: any) {
    const signedSignatures = signatures.filter((s: any) => s.status === 'signed');
    if (signedSignatures.length === 0) return 'N/A';

    const totalTime = signedSignatures.reduce((sum: any, sig: any) => {
      const created = new Date(sig.createdAt);
      const signed = new Date(sig.signedAt);
      return sum + (signed.getTime() - created.getTime());
    }, 0);

    const avgMs = totalTime / signedSignatures.length;
    const hours = Math.floor(avgMs / (1000 * 60 * 60));
    const minutes = Math.floor((avgMs % (1000 * 60 * 60)) / (1000 * 60));

    if (hours > 0) {
      return `${hours}h ${minutes}m`;
    }
    return `${minutes}m`;
  },

  /**
   * Batch create signature requests
   * @param {String} contractId - Contract ID
   * @param {Array} signerList - List of signers
   * @returns {Promise<Array>} Created signature requests
   */
  async createBatchSignatureRequests(contractId: any, signerList: any) {
    try {
      const requests: any[] = [];

      for (const signer of signerList) {
        const request = await (this as unknown as SignatureServiceContext).createSignatureRequest({
          contractId,
          signerEmail: signer.email,
          signerRole: signer.role,
          signerName: signer.name,
          signerPhone: signer.phone,
        });
        requests.push(request);
      }

      // Create audit log
      await (this as unknown as SignatureServiceContext).createAuditLog(contractId, 'system', 'batch_requests_created', {
        count: requests.length,
      });

      return requests;
    } catch (error: any) {
      throw new Error(`Failed to create batch signature requests: ${error.message}`);
    }
  },
};
