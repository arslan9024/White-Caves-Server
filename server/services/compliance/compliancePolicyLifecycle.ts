import CompliancePolicy from '../../models/compliance/CompliancePolicy.js';
import ApprovalWorkflow from '../../models/compliance/ApprovalWorkflow.js';

export async function signPolicyHelper(policyId: any, stageIndex: any, signerName: any, signerId: any, signatureData: any, ipAddress: any, deviceInfo: any) {
    try {
      const policy = await CompliancePolicy.findById(policyId);
      if (!policy) throw new Error('Policy not found');

      const workflow = await ApprovalWorkflow.findOne({ documentId: policyId });
      if (!workflow) throw new Error('Approval workflow not found');

      const stage = workflow.stages[stageIndex];
      if (!stage) throw new Error('Stage not found');

      // Add signature to stage
      stage.signingDetails = {
        method: 'digital',
        signatureUrl: signatureData.url,
        signedBy: signerName,
        signedDate: new Date(),
        ipAddress,
        deviceInfo
      };
      stage.signatureStatus = 'signed';

      // Add signature to policy
      policy.signatures.push({
        signedBy: signerName,
        signerName,
        signerId,
        role: stage.stageName,
        signatureDate: new Date(),
        method: 'digital',
        signatureUrl: signatureData.url,
        ipAddress,
        deviceInfo
      });

      // Add audit trail
      policy.auditTrail.push({
        action: 'document_signed',
        actor: signerName,
        actorId: signerId,
        timestamp: new Date(),
        details: `Policy signed by ${signerName} (${stage.stageName})`,
        ipAddress
      });

      await workflow.save();
      await policy.save();

      return { policy, workflow };
    } catch (error: any) {
      throw new Error(`Failed to sign policy: ${error.message}`);
    }
  }

  /**
   * Publish policy (make it active)
   */
export async function publishPolicyHelper(policyId: any, publishedBy: any, ipAddress: any) {
    try {
      const policy = await CompliancePolicy.findById(policyId);
      if (!policy) throw new Error('Policy not found');

      if (policy.status !== 'approved' && policy.status !== 'signed') {
        throw new Error('Only approved/signed policies can be published');
      }

      policy.status = 'active';
      policy.publishedAt = new Date();
      policy.publishedBy = publishedBy;
      policy.effectiveDate = new Date();

      // Calculate next review date (1 year from now)
      const nextReview = new Date();
      nextReview.setFullYear(nextReview.getFullYear() + 1);
      policy.nextReviewDate = nextReview;

      policy.auditTrail.push({
        action: 'policy_published',
        actor: publishedBy,
        timestamp: new Date(),
        details: `Policy published and activated. Effective date: ${policy.effectiveDate}`,
        ipAddress
      });

      await policy.save();
      return policy;
    } catch (error: any) {
      throw new Error(`Failed to publish policy: ${error.message}`);
    }
  }

  /**
   * Generate PDF version of policy
   */
export async function generatePDFHelper(policyId: any) {
    try {
      const policy = await CompliancePolicy.findById(policyId);
      if (!policy) throw new Error('Policy not found');

      // This would integrate with a PDF generation library (pdfkit, puppeteer, etc.)
      // For now, return the HTML content
      return {
        title: policy.title,
        version: policy.versionString,
        status: policy.status,
        effectiveDate: policy.effectiveDate,
        content: policy.content,
        signatures: policy.signatures,
        createdAt: policy.createdAt
      };
    } catch (error: any) {
      throw new Error(`Failed to generate PDF: ${error.message}`);
    }
  }

  /**
   * Get version history
   */
export async function getVersionHistoryHelper(policyId: any) {
    try {
      const policy = await CompliancePolicy.findById(policyId).select('versionHistory title policyType');
      if (!policy) throw new Error('Policy not found');

      return {
        policyTitle: policy.title,
        policyType: policy.policyType,
        versions: policy.versionHistory
      };
    } catch (error: any) {
      throw new Error(`Failed to get version history: ${error.message}`);
    }
  }

  /**
   * Archive policy
   */
export async function archivePolicyHelper(policyId: any, reason: any, archivedBy: any, ipAddress: any) {
    try {
      const policy = await CompliancePolicy.findById(policyId);
      if (!policy) throw new Error('Policy not found');

      policy.status = 'archived';
      policy.archivedAt = new Date();
      policy.archivedBy = archivedBy;
      policy.archivedReason = reason;

      policy.auditTrail.push({
        action: 'policy_archived',
        actor: archivedBy,
        timestamp: new Date(),
        details: `Policy archived. Reason: ${reason}`,
        ipAddress
      });

      await policy.save();
      return policy;
    } catch (error: any) {
      throw new Error(`Failed to archive policy: ${error.message}`);
    }
  }

  /**
   * Get compliance status summary
   */
export async function getComplianceStatusHelper() {
    try {
      const allPolicies = await CompliancePolicy.find({ status: { $in: ['active', 'approved'] } });
      
      const status = {
        activePolicies: allPolicies.filter((p: any) => p.status === 'active').length,
        approvedPolicies: allPolicies.filter((p: any) => p.status === 'approved').length,
        policiesNeedingReview: allPolicies.filter((p: any) => p.nextReviewDate && p.nextReviewDate < new Date()).length,
        upcomingReviews: allPolicies.map((p: any) => ({
          title: p.title,
          nextReviewDate: p.nextReviewDate,
          daysUntilReview: Math.ceil((new Date(p.nextReviewDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24))
        })).sort((a: any, b: any) => a.daysUntilReview - b.daysUntilReview).slice(0, 5)
      };

      return status;
    } catch (error: any) {
      throw new Error(`Failed to get compliance status: ${error.message}`);
  }
}
