import { signPolicyHelper, publishPolicyHelper, generatePDFHelper, getVersionHistoryHelper, archivePolicyHelper, getComplianceStatusHelper } from './compliancePolicyLifecycle.js';
import CompliancePolicy from '../../models/compliance/CompliancePolicy.js';
import ApprovalWorkflow from '../../models/compliance/ApprovalWorkflow.js';

/**
 * CompliancePolicyService
 * Manages creation, approval, versioning, and publication of AML/CFT compliance policies
 */

class CompliancePolicyService {
  /**
   * Create a new compliance policy
   */
  async createPolicy(policyData: any, createdBy: any, ipAddress: any) {
    try {
      const policy: any = new CompliancePolicy({
        ...policyData,
        createdBy,
        status: 'draft',
        version: { major: 1, minor: 0, patch: 0 }
      });

      // Add initial audit trail entry
      policy.auditTrail.push({
        action: 'policy_created',
        actor: createdBy,
        timestamp: new Date(),
        details: `Policy created: ${policyData.title}`,
        ipAddress
      });

      await policy.save();
      return policy;
    } catch (error: any) {
      throw new Error(`Failed to create policy: ${error.message}`);
    }
  }

  /**
   * Update policy content
   */
  async updatePolicyContent(policyId: any, newContent: any, updatedBy: any, ipAddress: any) {
    try {
      const policy: any = await CompliancePolicy.findById(policyId);
      if (!policy) throw new Error('Policy not found');

      // Save current version to history
      policy.versionHistory.push({
        version: policy.versionString,
        content: policy.content,
        createdDate: new Date(),
        createdBy: policy.updatedBy,
        status: policy.status
      });

      // Update content
      policy.content = newContent;
      policy.updatedBy = updatedBy;

      // Add audit trail
      policy.auditTrail.push({
        action: 'content_updated',
        actor: updatedBy,
        timestamp: new Date(),
        details: 'Policy content updated',
        ipAddress
      });

      await policy.save();
      return policy;
    } catch (error: any) {
      throw new Error(`Failed to update policy content: ${error.message}`);
    }
  }

  /**
   * Submit policy for review
   */
  async submitForReview(policyId: any, submittedBy: any, comments: any, ipAddress: any) {
    try {
      const policy: any = await CompliancePolicy.findById(policyId);
      if (!policy) throw new Error('Policy not found');

      if (policy.status !== 'draft') {
        throw new Error('Only draft policies can be submitted for review');
      }

      policy.status = 'under_review';
      policy.submittedBy = submittedBy;

      // Add audit trail
      policy.auditTrail.push({
        action: 'submitted_for_review',
        actor: submittedBy,
        timestamp: new Date(),
        details: comments || 'Policy submitted for review',
        ipAddress
      });

      await policy.save();

      // Create approval workflow
      await this.createApprovalWorkflow(policyId, policy.policyType, submittedBy);

      return policy;
    } catch (error: any) {
      throw new Error(`Failed to submit policy for review: ${error.message}`);
    }
  }

  /**
   * Create approval workflow for policy
   */
  async createApprovalWorkflow(policyId: any, policyType: any, submittedBy: any) {
    try {
      // Define approval stages based on policy type
      const stages = [
        {
          order: 1,
          stageName: 'Compliance Review',
          assignedTo: { name: 'Arslan Malik', role: 'Compliance Officer' },
          dueDate: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000) // 3 days
        },
        {
          order: 2,
          stageName: 'Legal Review',
          assignedTo: { name: 'Anna Petrova', role: 'Legal Counsel' },
          dueDate: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000) // 5 days
        },
        {
          order: 3,
          stageName: 'CEO Review',
          assignedTo: { name: 'Arslan Malik', role: 'CEO/Owner' },
          dueDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000), // 7 days
          signingRequired: true
        }
      ];

      if (policyType === 'AML_CFT') {
        stages.push({
          order: 4,
          stageName: 'Board Approval',
          assignedTo: { name: 'Board', role: 'Board of Directors' },
          dueDate: new Date(Date.now() + 10 * 24 * 60 * 60 * 1000), // 10 days
          signingRequired: true
        });
      }

      const workflow = new ApprovalWorkflow({
        documentId: policyId,
        documentType: 'CompliancePolicy',
        workflowType: 'policy_approval',
        stages,
        currentStage: 1,
        overallStatus: 'in_progress',
        submittedBy: {
          name: submittedBy,
          submitDate: new Date()
        },
        sla: {
          daysAllowed: 7,
          daysUsed: 0
        }
      });

      await workflow.save();
      return workflow;
    } catch (error: any) {
      throw new Error(`Failed to create approval workflow: ${error.message}`);
    }
  }

  /**
   * Approve a policy stage
   */
  async approveStage(policyId: any, stageIndex: any, approverId: any, approverName: any, ipAddress: any) {
    try {
      const policy: any = await CompliancePolicy.findById(policyId);
      if (!policy) throw new Error('Policy not found');

      const workflow = await ApprovalWorkflow.findOne({ documentId: policyId });
      if (!workflow) throw new Error('Approval workflow not found');

      const stage = workflow.stages[stageIndex];
      if (!stage) throw new Error('Stage not found');

      // Update stage status
      stage.status = 'approved';
      stage.completedDate = new Date();
      stage.reviewedBy = {
        name: approverName,
        id: approverId,
        timestamp: new Date()
      };

      // Move to next stage if available
      if (stageIndex < workflow.stages.length - 1) {
        workflow.currentStage = stageIndex + 2;
        workflow.stages[stageIndex + 1].status = 'in_progress';
        workflow.stages[stageIndex + 1].startedDate = new Date();
      } else {
        // All stages completed
        workflow.overallStatus = 'completed';
        workflow.completionDetails = {
          completedDate: new Date(),
          completedBy: approverName,
          finalApprover: approverName,
          completionStatus: 'approved'
        };

        // Update policy status
        policy.status = 'approved';
        policy.lastReviewDate = new Date();

        // Add approval chain entry
        const approvalEntry = policy.approvalChain.find((a: any) => a.stage === stage.stageName.toLowerCase().replace(' ', '_'));
        if (approvalEntry) {
          approvalEntry.status = 'approved';
          approvalEntry.approverName = approverName;
          approvalEntry.approverId = approverId;
          approvalEntry.approvalDate = new Date();
        }
      }

      // Add audit trails
      workflow.auditTrail.push({
        action: 'stage_approved',
        actor: approverName,
        actorId: approverId,
        timestamp: new Date(),
        details: `Stage "${stage.stageName}" approved`,
        ipAddress,
        stageNumber: stageIndex
      });

      policy.auditTrail.push({
        action: 'approval_stage_completed',
        actor: approverName,
        actorId: approverId,
        timestamp: new Date(),
        details: `${stage.stageName} stage approved by ${approverName}`,
        ipAddress
      });

      await workflow.save();
      await policy.save();

      return { policy, workflow };
    } catch (error: any) {
      throw new Error(`Failed to approve stage: ${error.message}`);
    }
  }

  /**
   * Reject a policy stage
   */
  async rejectStage(policyId: any, stageIndex: any, rejectorId: any, rejectorName: any, rejectionReason: any, ipAddress: any) {
    try {
      const policy: any = await CompliancePolicy.findById(policyId);
      if (!policy) throw new Error('Policy not found');

      const workflow = await ApprovalWorkflow.findOne({ documentId: policyId });
      if (!workflow) throw new Error('Approval workflow not found');

      const stage = workflow.stages[stageIndex];
      if (!stage) throw new Error('Stage not found');

      // Update stage status
      stage.status = 'rejected';
      stage.rejectionReason = rejectionReason;
      stage.completedDate = new Date();

      // Update workflow
      workflow.overallStatus = 'rejected';
      workflow.completionDetails = {
        completedDate: new Date(),
        completedBy: rejectorName,
        completionStatus: 'rejected',
        completionNotes: rejectionReason
      };

      // Update policy
      policy.status = 'draft'; // Return to draft for modifications

      // Add audit trails
      workflow.auditTrail.push({
        action: 'stage_rejected',
        actor: rejectorName,
        actorId: rejectorId,
        timestamp: new Date(),
        details: `Stage "${stage.stageName}" rejected: ${rejectionReason}`,
        ipAddress,
        stageNumber: stageIndex
      });

      policy.auditTrail.push({
        action: 'approval_stage_rejected',
        actor: rejectorName,
        actorId: rejectorId,
        timestamp: new Date(),
        details: `${stage.stageName} stage rejected. Reason: ${rejectionReason}`,
        ipAddress
      });

      await workflow.save();
      await policy.save();

      return { policy, workflow };
    } catch (error: any) {
      throw new Error(`Failed to reject stage: ${error.message}`);
    }
  }

  /**
   * Sign a policy (digital signature)
   */
  async signPolicy(policyId: any, stageIndex: any, signerName: any, signerId: any, signatureData: any, ipAddress: any, deviceInfo: any = null) { return signPolicyHelper(policyId, stageIndex, signerName, signerId, signatureData, ipAddress, deviceInfo); }
  async publishPolicy(policyId: any, publishedBy: any, ipAddress: any) { return publishPolicyHelper(policyId, publishedBy, ipAddress); }
  async generatePDF(policyId: any) { return generatePDFHelper(policyId); }
  async getVersionHistory(policyId: any) { return getVersionHistoryHelper(policyId); }
  async archivePolicy(policyId: any, reason: any, archivedBy: any, ipAddress: any) { return archivePolicyHelper(policyId, reason, archivedBy, ipAddress); }
  async getComplianceStatus() { return getComplianceStatusHelper(); }
}

export default new CompliancePolicyService();

