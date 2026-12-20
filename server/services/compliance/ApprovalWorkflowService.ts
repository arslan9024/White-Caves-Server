import { getAuditTrailHelper, getPendingApprovalsForUserHelper, notifyApproversHelper, generateApprovalCertificateHelper, exportWorkflowAsPDFHelper } from './approvalWorkflowNotifications.js';
/**
 * ApprovalWorkflowService.js
 * Manages digital approval workflows for compliance documents
 * Supports multi-stage approvals, signature tracking, and audit trails
 */

import ApprovalWorkflow from '../../models/compliance/ApprovalWorkflow';
import CompliancePolicy from '../../models/compliance/CompliancePolicy';
import ComplianceOfficerDesignation from '../../models/compliance/ComplianceOfficerDesignation';
import logger from '../../utils/logger';
import * as emailService from '../emailService';

class ApprovalWorkflowService {
  /**
   * Create a new approval workflow for a compliance document
   * @param {Object} workflowData - Workflow initialization data
   * @returns {Promise<Object>} Created workflow document
   */
  async createWorkflow(workflowData: any) {
    try {
      const {
        documentType,
        documentId,
        documentTitle,
        documentContent,
        initiatorId,
        initiatorName,
        approvalStages,
        requiredApprovers,
        dueDate,
      } = workflowData;

      // Validate required fields
      if (!documentType || !documentId || !initiatorId || !approvalStages || approvalStages.length === 0) {
        throw new Error('Missing required workflow fields');
      }

      // Create workflow object
      const workflow = new ApprovalWorkflow({
        documentType,
        documentId,
        documentTitle,
        documentContent,
        initiatorId,
        initiatorName,
        approvalStages: approvalStages.map((stage: any, index: any) => ({
          stageNumber: index + 1,
          stageName: stage.name,
          requiredApprovers: stage.approvers || [],
          status: 'pending',
          completedAt: null,
          approvals: [],
        })),
        requiredApprovers: requiredApprovers || [],
        status: 'pending',
        dueDate: dueDate || new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), // Default: 30 days
        auditTrail: [
          {
            action: 'workflow_created',
            actor: initiatorName,
            actorId: initiatorId,
            details: `Approval workflow initiated for ${documentTitle}`,
            timestamp: new Date(),
          },
        ],
      });

      // Save to database
      await workflow.save();

      logger.info(`Approval workflow created: ${workflow._id} for ${documentType} ${documentId}`);

      // Notify first stage approvers
      await this.notifyApprovers(workflow._id, 1);

      return workflow;
    } catch (error: any) {
      logger.error(`Error creating approval workflow: ${error.message}`);
      throw error;
    }
  }

  /**
   * Approve a document at the current stage
   * @param {string} workflowId - Approval workflow ID
   * @param {Object} approvalData - Approval details
   * @returns {Promise<Object>} Updated workflow
   */
  async approveDocument(workflowId: any, approvalData: any) {
    try {
      const {
        approverId,
        approverName,
        approverTitle,
        approverEmail,
        comments,
        signatureMethod, // 'digital', 'esignature', 'manual'
        signatureData, // Base64 or digital signature
      } = approvalData;

      const workflow = await ApprovalWorkflow.findById(workflowId);
      if (!workflow) {
        throw new Error('Workflow not found');
      }

      // Find current stage
      const currentStage = workflow.approvalStages.find((s: any) => s.status === 'pending');
      if (!currentStage) {
        throw new Error('No pending approval stages found');
      }

      // Check if approver is authorized for this stage
      const isAuthorized = currentStage.requiredApprovers.some(
        (approver: any) =>
          approver.approverId === approverId || approver.email === approverEmail
      );

      if (!isAuthorized) {
        throw new Error('User is not authorized to approve at this stage');
      }

      // Add approval record
      currentStage.approvals.push({
        approverId,
        approverName,
        approverTitle,
        approverEmail,
        status: 'approved',
        comments: comments || '',
        signatureMethod,
        signatureData: signatureData || null,
        approvalTimestamp: new Date(),
      });

      // Check if all required approvers have approved
      const approversForStage = currentStage.requiredApprovers.length;
      const approvalsCount = currentStage.approvals.filter((a: any) => a.status === 'approved').length;

      if (approvalsCount === approversForStage) {
        // Move to next stage or complete workflow
        currentStage.status = 'completed';
        currentStage.completedAt = new Date();

        const nextStageIndex = workflow.approvalStages.findIndex((s: any) => s.status === 'pending');

        if (nextStageIndex === -1) {
          // All stages completed
          workflow.status = 'approved';
          workflow.approvedAt = new Date();

          // Add completion audit trail
          workflow.auditTrail.push({
            action: 'workflow_approved',
            actor: approverName,
            actorId: approverId,
            details: 'All approval stages completed successfully',
            timestamp: new Date(),
          });
        } else {
          // Notify next stage approvers
          workflow.auditTrail.push({
            action: 'stage_completed',
            actor: approverName,
            actorId: approverId,
            details: `Stage ${currentStage.stageNumber} completed. Moving to stage ${nextStageIndex + 1}`,
            timestamp: new Date(),
          });

          await this.notifyApprovers(workflowId, nextStageIndex + 1);
        }
      }

      // Add approval audit trail
      workflow.auditTrail.push({
        action: 'document_approved',
        actor: approverName,
        actorId: approverId,
        details: `${approverName} (${approverTitle}) approved the document${comments ? ': ' + comments : ''}`,
        timestamp: new Date(),
      });

      // Save updated workflow
      await workflow.save();

      logger.info(`Document approved in workflow ${workflowId} by ${approverName}`);

      return workflow;
    } catch (error: any) {
      logger.error(`Error approving document: ${error.message}`);
      throw error;
    }
  }

  /**
   * Reject a document with reason
   * @param {string} workflowId - Approval workflow ID
   * @param {Object} rejectionData - Rejection details
   * @returns {Promise<Object>} Updated workflow
   */
  async rejectDocument(workflowId: any, rejectionData: any) {
    try {
      const {
        approverId,
        approverName,
        rejectionReason,
        requirementsForResubmission,
      } = rejectionData;

      const workflow = await ApprovalWorkflow.findById(workflowId);
      if (!workflow) {
        throw new Error('Workflow not found');
      }

      const currentStage = workflow.approvalStages.find((s: any) => s.status === 'pending');
      if (!currentStage) {
        throw new Error('No pending approval stages');
      }

      // Record rejection
      currentStage.status = 'rejected';
      currentStage.rejectionReason = rejectionReason;
      currentStage.requirementsForResubmission = requirementsForResubmission || [];

      // Update workflow status
      workflow.status = 'rejected';
      workflow.rejectedAt = new Date();

      // Add audit trail
      workflow.auditTrail.push({
        action: 'document_rejected',
        actor: approverName,
        actorId: approverId,
        details: `Rejection Reason: ${rejectionReason}. Requirements: ${(requirementsForResubmission || []).join(', ')}`,
        timestamp: new Date(),
      });

      await workflow.save();

      // Notify initiator
      const typedEmailService = emailService as {
        sendRejectionNotification?: (
          wf: unknown,
          reason: string,
          requirements?: string[]
        ) => Promise<void>;
      };
      await typedEmailService.sendRejectionNotification?.(workflow, rejectionReason, requirementsForResubmission);

      logger.info(`Document rejected in workflow ${workflowId} by ${approverName}`);

      return workflow;
    } catch (error: any) {
      logger.error(`Error rejecting document: ${error.message}`);
      throw error;
    }
  }

  /**
   * Get workflow status and history
   * @param {string} workflowId - Approval workflow ID
   * @returns {Promise<Object>} Workflow details
   */
  async getWorkflowStatus(workflowId: any) {
    try {
      const workflow = await ApprovalWorkflow.findById(workflowId)
        .select(
          'documentType documentTitle status approvalStages auditTrail initiatorName initiatorId createdAt dueDate'
        )
        .lean<any>();

      if (!workflow) {
        throw new Error('Workflow not found');
      }

      // Calculate progress
      const totalStages = workflow.approvalStages.length;
      const completedStages = workflow.approvalStages.filter((s: any) => s.status === 'completed').length;
      const progressPercentage = (completedStages / totalStages) * 100;

      return {
        ...workflow,
        progressPercentage: Math.round(progressPercentage),
        completedStages,
        totalStages,
      };
    } catch (error: any) {
      logger.error(`Error retrieving workflow status: ${error.message}`);
      throw error;
    }
  }

  /**
   * Get all workflows for a document
   * @param {string} documentId - Document ID
   * @param {string} documentType - Document type
   * @returns {Promise<Array>} List of workflows
   */
  async getDocumentWorkflows(documentId: any, documentType: any) {
    try {
      const workflows = await ApprovalWorkflow.find({
        documentId,
        documentType,
      })
        .select(
          'status documentTitle initiatorName createdAt approvedAt rejectedAt approvalStages'
        )
        .lean<any>();

      return workflows;
    } catch (error: any) {
      logger.error(`Error retrieving document workflows: ${error.message}`);
      throw error;
    }
  }

  /**
   * Get audit trail for a workflow
   * @param {string} workflowId - Approval workflow ID
   * @returns {Promise<Array>} Audit trail entries
   */
  async getAuditTrail(workflowId: any) { return getAuditTrailHelper(workflowId); }
  async getPendingApprovalsForUser(userId: any, userEmail: any) { return getPendingApprovalsForUserHelper(userId, userEmail); }
  async notifyApprovers(workflowId: any, stageNumber: any) { return notifyApproversHelper(workflowId, stageNumber); }
  async generateApprovalCertificate(workflowId: any) { return generateApprovalCertificateHelper(workflowId); }
  async exportWorkflowAsPDF(workflowId: any) { return exportWorkflowAsPDFHelper(workflowId); }
}
module.exports = new ApprovalWorkflowService();

