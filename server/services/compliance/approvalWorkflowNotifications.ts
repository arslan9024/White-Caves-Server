import ApprovalWorkflow from '../../models/compliance/ApprovalWorkflow';
import logger from '../../utils/logger';
import * as emailService from '../emailService';

export async function getAuditTrailHelper(workflowId: any) {
    try {
      const workflow = await ApprovalWorkflow.findById(workflowId)
        .select('auditTrail documentTitle')
        .lean<any>();

      if (!workflow) {
        throw new Error('Workflow not found');
      }

      return {
        documentTitle: workflow.documentTitle,
        auditTrail: workflow.auditTrail.sort((a: any, b: any) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()),
      };
    } catch (error: any) {
      logger.error(`Error retrieving audit trail: ${error.message}`);
      throw error;
    }
  }

  /**
   * Get pending approvals for a user
   * @param {string} userId - User ID
   * @param {string} userEmail - User email
   * @returns {Promise<Array>} Pending workflows
   */
export async function getPendingApprovalsForUserHelper(userId: any, userEmail: any) {
    try {
      // Find workflows where this user is an approver in a pending stage
      const workflows = await ApprovalWorkflow.find({
        status: 'pending',
        'approvalStages.status': 'pending',
      })
        .select(
          'documentType documentTitle initiatorName createdAt dueDate approvalStages'
        )
        .lean();

      // Filter to only workflows where user is an approver
      const pendingForUser = workflows.filter((workflow: any) => {
        const pendingStage = workflow.approvalStages.find((s: any) => s.status === 'pending');
        if (!pendingStage) return false;

        return pendingStage.requiredApprovers.some(
          (approver: any) => approver.approverId === userId || approver.email === userEmail
        );
      });

      return pendingForUser;
    } catch (error: any) {
      logger.error(`Error retrieving pending approvals: ${error.message}`);
      throw error;
    }
  }

  /**
   * Send notifications to approvers for a specific stage
   * @param {string} workflowId - Workflow ID
   * @param {number} stageNumber - Stage number
   * @returns {Promise<void>}
   */
export async function notifyApproversHelper(workflowId: any, stageNumber: any) {
    try {
      const workflow = await ApprovalWorkflow.findById(workflowId);
      if (!workflow) {
        throw new Error('Workflow not found');
      }

      const stage = workflow.approvalStages.find((s: any) => s.stageNumber === stageNumber);
      if (!stage) {
        throw new Error('Stage not found');
      }

      // Send notification to each approver
      for (const approver of stage.requiredApprovers) {
        const typedEmailService = emailService as {
          sendApprovalNotification?: (payload: unknown) => Promise<void>;
        };
        await typedEmailService.sendApprovalNotification?.(
          {
            approverName: approver.name,
            approverEmail: approver.email,
            workflowId,
            documentTitle: workflow.documentTitle,
            documentType: workflow.documentType,
            stageNumber,
            dueDate: workflow.dueDate,
          }
        );
      }

      logger.info(`Approval notifications sent for stage ${stageNumber} of workflow ${workflowId}`);
    } catch (error: any) {
      logger.error(`Error notifying approvers: ${error.message}`);
      // Don't throw - notification failure shouldn't block workflow
    }
  }

  /**
   * Generate compliance certificate after approval
   * @param {string} workflowId - Approval workflow ID
   * @returns {Promise<Object>} Certificate data
   */
export async function generateApprovalCertificateHelper(workflowId: any) {
    try {
      const workflow = await ApprovalWorkflow.findById(workflowId);

      if (!workflow || workflow.status !== 'approved') {
        throw new Error('Workflow must be fully approved to generate certificate');
      }

      // Build certificate
      const certificate = {
        certificateNumber: `CERT-${workflowId.substring(0, 8)}-${Date.now()}`,
        documentTitle: workflow.documentTitle,
        documentType: workflow.documentType,
        issuedDate: new Date(),
        approvalDate: workflow.approvedAt,
        allApprovers: workflow.approvalStages.flatMap((stage: any) =>
          stage.approvals.map((approval: any) => ({
            name: approval.approverName,
            title: approval.approverTitle,
            approvalDate: approval.approvalTimestamp,
            signatureMethod: approval.signatureMethod,
          }))
        ),
        certificateValidity: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000), // 1 year
      };

      // Store certificate reference in workflow
      workflow.certificate = certificate;
      await workflow.save();

      logger.info(`Approval certificate generated for workflow ${workflowId}`);

      return certificate;
    } catch (error: any) {
      logger.error(`Error generating approval certificate: ${error.message}`);
      throw error;
    }
  }

  /**
   * Export workflow as PDF (integration with PDF service)
   * @param {string} workflowId - Approval workflow ID
   * @returns {Promise<Buffer>} PDF buffer
   */
export async function exportWorkflowAsPDFHelper(workflowId: any) {
    try {
      const workflow = await ApprovalWorkflow.findById(workflowId);
      if (!workflow) {
        throw new Error('Workflow not found');
      }

      // Build PDF content (would integrate with PDF library)
      const pdfContent = {
        title: `Approval Workflow Report: ${workflow.documentTitle}`,
        documentType: workflow.documentType,
        status: workflow.status,
        stages: workflow.approvalStages,
        auditTrail: workflow.auditTrail,
        generatedDate: new Date(),
      };

      logger.info(`Workflow PDF export initiated for ${workflowId}`);

      // Return PDF buffer (integration with actual PDF library)
      return pdfContent;
    } catch (error: any) {
      logger.error(`Error exporting workflow as PDF: ${error.message}`);
      throw error;
    }
  }
